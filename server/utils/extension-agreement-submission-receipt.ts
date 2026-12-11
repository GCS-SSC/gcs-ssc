import { createHash } from 'node:crypto'
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { defineI18nMiddleware } from '@intlify/h3'
import type { GcsExtensionPortalAgreementSubmissionsV1, GcsExtensionPortalFinancialFollowUpTargetV1 } from '@gcs-ssc/extensions/server'
import { createEvent, type H3Event } from 'h3'
import type { Transaction } from 'kysely'
import { z } from 'zod'
import { AgreementSubmissionReceiptSchema } from '~~/shared/types/agreement-submission'
import { agreementSubmissionTargetSchemas } from '~~/shared/types/schemas/agreement-submission-targets'
import { PositivePostgresBigintIdSchema } from '~~/shared/types/schemas/common'
import type { Database } from '~~/shared/types/database'
import { resolveAgreementScopeContext } from './agreement'
import { applyAgreementSubmissionFollowUp } from './extension-agreement-submission-follow-ups'
import { projectAgreementSubmissionFollowUps } from './extension-agreement-submission-follow-up-projection'
import { persistAgreementSubmissionReceipt } from './agreement-submissions'
import { lockAgreementProfileForUpdate } from './agreement-write-transaction'
import { isAgreementSubmittingProponentAvailable } from './agreement-submitting-proponent'
import { throwIfAgreementFinancialBudgetError } from './agreement-financial-budget-errors'
import { withAuditExecution } from '@gcs-ssc-portal-portail/audit/kysely'
import { throwApiError } from './api-errors'
import { parseI18n } from './api-validate'
import { authorizeFreshAssignedItem, authorizeWithFreshAuthContext, type AuthContext } from '~~/server/auth/authorize'
import { lockAndValidateAssignee } from './entity-assignment-write'
import { lockExtensionLifecycleScope, lockRegisteredExtensionAgreementLifecycle } from './extensions'
import { lockTransferPaymentStreams } from './transfer-payment-stream-lock'

const sourceId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/)
const receiptScope = z.strictObject({
  source: z.strictObject({
    connectionId: sourceId,
    submissionId: sourceId,
    itemId: sourceId,
    sequence: PositivePostgresBigintIdSchema,
    revision: z.number().int().positive().max(2147483647)
  }),
  kind: z.enum(['claim', 'forecast']),
  payload: z.object({ agreementId: PositivePostgresBigintIdSchema, streamId: PositivePostgresBigintIdSchema }).passthrough(),
  evidence: z.unknown()
})

export const portalAgreementSubmissionSourceSystem = (extensionKey: string, agencyId: string, connectionId: string, itemId: string) =>
  `portal:${createHash('sha256').update(JSON.stringify([extensionKey, agencyId, connectionId, itemId])).digest('hex')}`

const backgroundTranslation = defineI18nMiddleware({
  locale: () => 'en',
  missingWarn: false,
  fallbackWarn: false
})

const createBackgroundReceiptEvent = async (trx: Transaction<Database>) => {
  const request = new IncomingMessage(new Socket())
  const event = createEvent(request, new ServerResponse(request))
  event.context.$db = trx
  await backgroundTranslation.onRequest(event)
  return event
}

type ReceiptAuthorization = {
  trx: Transaction<Database>
  agencyId: string
  staff?: { event: H3Event; auth: AuthContext }
}

const followUpTargetSchema = z.object({
  source: receiptScope.shape.source,
  nativeId: PositivePostgresBigintIdSchema,
  nativeSubmissionId: PositivePostgresBigintIdSchema
})

const findFinancialFollowUpSubmission = (
  trx: Transaction<Database>, extensionKey: string, agencyId: string, target: GcsExtensionPortalFinancialFollowUpTargetV1, lock = false
) => {
  const query = trx.selectFrom('Funding_Case_Agreement_Submission').selectAll()
    .where('id', '=', target.nativeSubmissionId).where('egcs_fc_result', '=', target.nativeId)
    .where('egcs_fc_sourcesystem', '=', portalAgreementSubmissionSourceSystem(extensionKey, agencyId, target.source.connectionId, target.source.itemId))
    .where('egcs_fc_sourceid', '=', target.source.submissionId)
    .where('egcs_fc_sourcerevision', '=', String(target.source.revision)).where('_deleted', '=', false)
  return (lock ? query.forUpdate() : query).executeTakeFirst()
}

const withFinancialFollowUpTarget = async <T>(
  extensionKey: string, authorization: ReceiptAuthorization, target: GcsExtensionPortalFinancialFollowUpTargetV1,
  action: 'read' | 'update', operation: (row: NonNullable<Awaited<ReturnType<typeof findFinancialFollowUpSubmission>>>, proponentId: string) => Promise<T>
) => {
  const { trx, agencyId, staff } = authorization
  const parsed = followUpTargetSchema.safeParse(target)
  if (!parsed.success) return
  const event = staff?.event ?? await createBackgroundReceiptEvent(trx)
  const initial = await findFinancialFollowUpSubmission(trx, extensionKey, agencyId, parsed.data)
  if (!initial) return
  const agreementId = initial.egcs_fc_fundingagreement
  const scope = await resolveAgreementScopeContext(agreementId, trx)
  if (scope?.agencyId !== agencyId) return
  return await withAuditExecution({ type: 'agency', agencyId }, async () => {
    await lockExtensionLifecycleScope(trx, extensionKey, agencyId, scope.streamId)
    if (!(await lockTransferPaymentStreams(trx, [scope.streamId])).has(scope.streamId)) return
    await lockRegisteredExtensionAgreementLifecycle(event, trx, {
      agreementId, agencyId, currentStreamId: scope.streamId, targetStreamIds: [scope.streamId]
    })
    if (!await lockAgreementProfileForUpdate(trx, agreementId)) return
    const current = await resolveAgreementScopeContext(agreementId, trx)
    if (current?.agencyId !== agencyId || current.streamId !== scope.streamId) return
    if (staff) {
      await authorizeWithFreshAuthContext(event, staff.auth, 'agency', 'delete', { type: 'agency', agencyId })
      await authorizeFreshAssignedItem(event, trx, staff.auth, 'fundingcaseagreement', agreementId, action)
    }
    const row = await findFinancialFollowUpSubmission(trx, extensionKey, agencyId, parsed.data, true)
    if (row?.egcs_fc_fundingagreement !== agreementId) return
    const targetTable = row.egcs_fc_target === 'claim' ? 'Funding_Case_Agreement_Claim' : 'Funding_Case_Agreement_Forecast'
    const recipient = await trx.selectFrom(targetTable).select('egcs_fc_applicantrecipient')
      .where('id', '=', parsed.data.nativeId).where('egcs_fc_fundingagreement', '=', agreementId)
      .where('_deleted', '=', false).forShare().executeTakeFirst()
    const receipt = await trx.selectFrom('Funding_Case_Agreement_Submission_Event')
      .select('egcs_fc_payload').where('egcs_fc_submission', '=', row.id)
      .where('egcs_fc_sourcerevision', '=', row.egcs_fc_sourcerevision)
      .where('egcs_fc_kind', '=', 'received').where('_deleted', '=', false).executeTakeFirst()
    const original = z.object({ applicantRecipientId: PositivePostgresBigintIdSchema }).safeParse(receipt?.egcs_fc_payload)
    if (!recipient || !original.success || original.data.applicantRecipientId !== recipient.egcs_fc_applicantrecipient
      || !await isAgreementSubmittingProponentAvailable(trx, agreementId, recipient.egcs_fc_applicantrecipient)) return
    return await operation(row, recipient.egcs_fc_applicantrecipient)
  })
}

export const createExtensionAgreementSubmissionReceipt = (
  extensionKey: string,
  authorize: (db: unknown) => Promise<ReceiptAuthorization>
): Required<GcsExtensionPortalAgreementSubmissionsV1> => ({
  applyFollowUp: async (db, command) => {
    const authorization = await authorize(db)
    return await withFinancialFollowUpTarget(extensionKey, authorization, {
      source: command.source, nativeId: command.evidence.nativeId, nativeSubmissionId: command.evidence.nativeSubmissionId
    }, 'update', (row, proponentId) => applyAgreementSubmissionFollowUp(authorization.trx, row, proponentId, command))
    ?? { status: 'blocked', reason: 'submission-scope-changed' }
  },
  projectFollowUps: async (db, target) => {
    const authorization = await authorize(db)
    return await withFinancialFollowUpTarget(extensionKey, authorization, target, 'read',
      row => projectAgreementSubmissionFollowUps(authorization.trx, row)) ?? []
  },
  receive: async (db, command) => {
    const { trx, agencyId, staff } = await authorize(db)
    const event = staff?.event ?? await createBackgroundReceiptEvent(trx)
    if (staff) {
      await authorizeWithFreshAuthContext(event, staff.auth, 'agency', 'delete', { type: 'agency', agencyId })
    }
    const input = await parseI18n(event, receiptScope, command)
    const { agreementId, streamId, ...payload } = input.payload
    const { source, kind } = input
    const receipt = await parseI18n(event, AgreementSubmissionReceiptSchema, {
      target: kind,
      sourceSystem: portalAgreementSubmissionSourceSystem(extensionKey, agencyId, source.connectionId, source.itemId),
      sourceId: source.submissionId,
      sourceRevision: String(source.revision),
      formatVersion: 1,
      payload: { ...payload, portalEvidence: { source, evidence: input.evidence } }
    })
    const target = await parseI18n(event, agreementSubmissionTargetSchemas[kind], receipt.payload)

    return await withAuditExecution({ type: 'agency', agencyId }, async () => {
      const initial = await resolveAgreementScopeContext(agreementId, trx)
      if (initial?.agencyId !== agencyId || initial.streamId !== streamId) {
        return { status: 'blocked', reason: 'agreement-unavailable' }
      }

      await lockExtensionLifecycleScope(trx, extensionKey, agencyId, streamId)
      if (!(await lockTransferPaymentStreams(trx, [streamId])).has(streamId)) {
        return { status: 'blocked', reason: 'agreement-unavailable' }
      }
      await lockRegisteredExtensionAgreementLifecycle(event, trx, {
        agreementId, agencyId, currentStreamId: streamId, targetStreamIds: [streamId]
      })
      if (!await lockAgreementProfileForUpdate(trx, agreementId)) {
        return { status: 'blocked', reason: 'agreement-unavailable' }
      }
      const current = await resolveAgreementScopeContext(agreementId, trx)
      if (current?.agencyId !== agencyId || current.streamId !== streamId || current.profileId !== initial.profileId) {
        return { status: 'blocked', reason: 'agreement-unavailable' }
      }
      if (staff) {
        await authorizeFreshAssignedItem(event, trx, staff.auth, 'fundingcaseagreement', agreementId, 'create')
      }
      if (!await isAgreementSubmittingProponentAvailable(trx, agreementId, target.applicantRecipientId)) {
        return { status: 'blocked', reason: 'proponent-unavailable' }
      }

      const original = await trx.selectFrom('Funding_Case_Agreement_Submission as submission')
        .innerJoin('Funding_Case_Agreement_Profile as agreement', 'agreement.id', 'submission.egcs_fc_fundingagreement')
        .innerJoin('Transfer_Payment_Stream as stream', 'stream.id', 'agreement.egcs_fc_transferpaymentstream')
        .innerJoin('Transfer_Payment_Profile as program', 'program.id', 'stream.egcs_tp_transferpaymentprofile')
        .select('submission.egcs_fc_fundingagreement')
        .where('program.egcs_tp_agency', '=', agencyId)
        .where('submission.egcs_fc_sourcesystem', '=', receipt.sourceSystem)
        .where('submission.egcs_fc_sourceid', '=', receipt.sourceId)
        .where('submission.egcs_fc_fundingagreement', '!=', agreementId)
        .executeTakeFirst()
      if (original) {
        return { status: 'blocked', reason: 'submission-source-conflict' }
      }

      try {
        const row = await persistAgreementSubmissionReceipt(event, trx, current, receipt, {
          trustPortalFields: true,
          previousSourceRevision: source.revision === 1 ? null : String(source.revision - 1),
          authorizePrimary: async commonUserId => await lockAndValidateAssignee(event, trx, commonUserId, {
            entityType: 'fundingcaseagreement',
            entityId: agreementId
          }, { noWait: true })
        })
        if (!row.egcs_fc_result) {
          return await throwApiError(event, { statusCode: 409, code: 'SUBMISSION_SOURCE_CONFLICT', key: 'submission.errors.source_conflict' })
        }
        return { status: 'received', agreementSubmissionId: row.id, targetId: row.egcs_fc_result }
      } catch (error: unknown) {
        await throwIfAgreementFinancialBudgetError(event, error)
        throw error
      }
    })
  }
})
