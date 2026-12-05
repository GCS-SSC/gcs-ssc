import type { Transaction } from 'kysely'
import type {
  GcsExtensionWriteAuthorization,
  GcsPortalAdminAgencySnapshotV1,
  GcsPortalAgencyContextOptionsV1,
  GcsPortalAgencyContextPageRequestV1,
  GcsPortalAgencyContextPageV1
} from '@gcs-ssc/extensions/server'
import type { Database } from '~~/shared/types/database'
import { isExtensionEnabledForAgency, lockExtensionLifecycleScope, requireRegisteredExtension } from './extensions'
import { resolveAgreementScopeContext } from './agreement'
import { projectPortalSubmissionStatusV1 } from './portal-submission-status'
import { projectPortalAgencyContextV1 } from './portal-agency-context'
import { lockTransferPaymentStreams } from './transfer-payment-stream-lock'
import { lockBusinessStatus } from './business-status-runtime'
import { hasActiveAgreementCloseoutWorkflow } from './agreement-closeout'
import { createAgreementClaimAggregate } from './agreement-claim'
import { createAgreementForecastAggregate } from './agreement-forecast-import'
import {
  createScheduledFundingCaseIntake, ExternalFundingCaseIntakeInputSchema, projectFundingOpportunityForPortal, receiveFundingCaseIntake
} from './funding-case-exchange'

const primaryAssignee = async (trx: Transaction<Database>, agreementId: string): Promise<string> => {
  const assignee = await trx.selectFrom('Common_Entity_Assignment as assignment')
    .innerJoin('Common_User as commonUser', 'commonUser.id', 'assignment.egcs_cn_user')
    .innerJoin('user as authUser', 'authUser.id', 'commonUser.egcs_cn_authuserid')
    .select('commonUser.id')
    .where('assignment.egcs_cn_entitytype', '=', 'fundingcaseagreement')
    .where('assignment.egcs_cn_entityid', '=', agreementId)
    .where('assignment.egcs_cn_isprimary', '=', true)
    .where('assignment._deleted', '=', false)
    .where('commonUser._deleted', '=', false)
    .where('authUser._deleted', '=', false)
    .forUpdate('assignment').executeTakeFirst()
  if (!assignee) throw new Error('The Agreement needs an active primary user assignee before portal imports can run.')
  return String(assignee.id)
}

export const createScheduledExtensionWriteAuthorization = (
  extensionKey: string, agencyId: string
): GcsExtensionWriteAuthorization => {
  let lockedDb: Transaction<Database> | null = null
  const operationCapabilities = {
    agreement: 'scheduled-agreement-import',
    intake: 'scheduled-intake-import',
    receipt: 'agreement-submission-receipt',
    projection: 'portal-agency-context-v1'
  } as const
  const operationNames = {
    scope: 'scheduled import',
    agreement: 'scheduled Agreement import',
    intake: 'scheduled Intake import',
    receipt: 'scheduled Agreement receipt',
    projection: 'scheduled Portal agency projection'
  } as const
  const requireCurrent = async (
    rawDb: unknown,
    purpose: 'scope' | keyof typeof operationCapabilities
  ): Promise<Transaction<Database>> => {
    const trx = rawDb as Transaction<Database>
    if (!trx?.isTransaction || lockedDb !== trx) throw new Error('Scheduled portal import lost its authorized transaction.')
    const extension = await requireRegisteredExtension(extensionKey)
    const capabilities = extension.requiredHostCapabilities
    const permitted = purpose === 'scope'
      ? Object.values(operationCapabilities).some(capability => capabilities.includes(capability))
      : capabilities.includes(operationCapabilities[purpose])
    if (!permitted) throw new Error(`This extension has not declared ${operationNames[purpose]} access.`)
    if (capabilities.includes('agreement-submission-receipt') || capabilities.includes('portal-agency-context-v1')) {
      await lockExtensionLifecycleScope(trx, extensionKey, agencyId)
    }
    const agency = await trx.selectFrom('Agency_Profile').select('id')
      .where('id', '=', agencyId).where('_deleted', '=', false).forUpdate().executeTakeFirst()
    if (!agency || !await isExtensionEnabledForAgency(trx, extensionKey, agencyId))
      throw new Error('The portal connector is not enabled for this agency.')
    return trx
  }
  async function project(rawDb: unknown, requestedAgencyId: string, page?: undefined, options?: GcsPortalAgencyContextOptionsV1): Promise<GcsPortalAdminAgencySnapshotV1>
  async function project(rawDb: unknown, requestedAgencyId: string, page: GcsPortalAgencyContextPageRequestV1, options?: GcsPortalAgencyContextOptionsV1): Promise<GcsPortalAgencyContextPageV1>
  // eslint-disable-next-line prefer-arrow/prefer-arrow-functions
  async function project(rawDb: unknown, requestedAgencyId: string, page?: GcsPortalAgencyContextPageRequestV1, options?: GcsPortalAgencyContextOptionsV1) {
    if (requestedAgencyId !== agencyId) throw new Error('Scheduled Portal agency projection is outside its authorized agency.')
    const trx = await requireCurrent(rawDb, 'projection')
    const authority = { kind: 'agency_service', agencyId } as const
    return page === undefined
      ? await projectPortalAgencyContextV1(trx, authority, agencyId, undefined, options)
      : await projectPortalAgencyContextV1(trx, authority, agencyId, page, options)
  }
  const lockAgreement = async (rawDb: unknown, agreementId: string, streamId: string,
    recipientId?: string) => {
    const trx = await requireCurrent(rawDb, 'agreement')
    if (!(await lockTransferPaymentStreams(trx, [streamId])).has(streamId))
      throw new Error('The Agreement stream is unavailable.')
    const agreement = await trx.selectFrom('Funding_Case_Agreement_Profile')
      .select(['id', 'egcs_fc_status']).where('id', '=', agreementId).where('_deleted', '=', false)
      .forUpdate().executeTakeFirst()
    const scope = await resolveAgreementScopeContext(agreementId, trx)
    if (!agreement || !scope || scope.agencyId !== agencyId || scope.streamId !== streamId)
      throw new Error('The Agreement is unavailable in this agency.')
    if (recipientId) {
      const recipient = await trx.selectFrom('Funding_Case_Agreement_Applicant_Recipient')
        .select('id').where('egcs_fc_fundingagreement', '=', agreementId)
        .where('egcs_fc_applicantrecipient', '=', recipientId).where('_deleted', '=', false)
        .forUpdate().executeTakeFirst()
      if (!recipient) throw new Error('The verified recipient is no longer linked to this Agreement.')
    }
    await lockBusinessStatus(trx, 'fundingcaseagreement', agreementId)
    if (await hasActiveAgreementCloseoutWorkflow(trx, agreementId))
      throw new Error('The Agreement is in closeout and cannot accept portal submissions.')
    return { trx, assigneeId: await primaryAssignee(trx, agreementId) }
  }
  const intakeReceiptTransaction = async (rawDb: unknown) => {
    const trx = await requireCurrent(rawDb, 'intake')
    const extension = await requireRegisteredExtension(extensionKey)
    if (!extension.requiredHostCapabilities.includes('funding-case-intake-receipt')) {
      throw new Error('This extension has not declared scheduled Intake receipt access.')
    }
    return trx
  }
  const financialFollowUps = async () => {
    const { createExtensionAgreementSubmissionReceipt } = await import('./extension-agreement-submission-receipt')
    return createExtensionAgreementSubmissionReceipt(extensionKey, async rawDb => ({
      trx: await requireCurrent(rawDb, 'receipt'), agencyId
    }))
  }
  const agencyService = { kind: 'agency_service', agencyId } as const
  return {
    projectPortalAgencyContextV1: project,
    projectPortalSubmissionStatusV1: async (db, input) => {
      const trx = input.kind === 'intake'
        ? await intakeReceiptTransaction(db)
        : await requireCurrent(db, 'receipt')
      return await projectPortalSubmissionStatusV1(trx, { extensionKey, agencyId }, input)
    },
    portalAgreementSubmissionsV1: {
      receive: async (db, command) => await (await financialFollowUps()).receive(db, command),
      applyFollowUp: async (db, command) => await (await financialFollowUps()).applyFollowUp(db, command),
      projectFollowUps: async (db, target) => await (await financialFollowUps()).projectFollowUps(db, target)
    },
    lockAuthState: async (rawDb) => {
      const trx = rawDb as Transaction<Database>
      if (!trx?.isTransaction) throw new Error('Scheduled portal import requires an active transaction.')
      lockedDb = trx
      try {
        await requireCurrent(trx, 'scope')
      } catch (error) {
        lockedDb = null
        throw error
      }
    },
    authorizeCurrentEntity: async (rawDb) => { await requireCurrent(rawDb, 'scope') },
    authorizeCurrentScope: async (rawDb) => { await requireCurrent(rawDb, 'scope') },
    createFundingCaseIntake: async (rawDb, rawInput) => {
      const trx = await requireCurrent(rawDb, 'intake')
      return createScheduledFundingCaseIntake(trx, agencyId, ExternalFundingCaseIntakeInputSchema.parse(rawInput))
    },
    projectFundingOpportunity: async (rawDb, opportunityId) => {
      const trx = await intakeReceiptTransaction(rawDb)
      return projectFundingOpportunityForPortal(trx, agencyService, opportunityId, { agencyId }, { includeInactive: true })
    },
    receiveFundingCaseIntake: async (rawDb, input) => {
      const trx = await intakeReceiptTransaction(rawDb)
      return receiveFundingCaseIntake(trx, agencyService, input, { agencyId })
    },
    createAgreementClaim: async (rawDb, input) => {
      if (!input.applicantRecipientId) throw new Error('Scheduled Claim import requires a verified recipient.')
      const { trx, assigneeId } = await lockAgreement(rawDb, input.agreementId, input.streamId,
        input.applicantRecipientId)
      return createAgreementClaimAggregate(trx, input, agencyId, assigneeId)
    },
    createAgreementForecast: async (rawDb, input) => {
      const { trx, assigneeId } = await lockAgreement(rawDb, input.agreementId, input.streamId,
        input.applicantRecipientId)
      return createAgreementForecastAggregate(trx, input, agencyId, assigneeId)
    }
  }
}
