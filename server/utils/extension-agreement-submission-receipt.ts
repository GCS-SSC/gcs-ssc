import { createHash } from 'node:crypto'
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { defineI18nMiddleware } from '@intlify/h3'
import type { GcsExtensionPortalAgreementSubmissionsV1 } from '@gcs-ssc/extensions/server'
import { createEvent, type H3Event } from 'h3'
import type { Transaction } from 'kysely'
import { z } from 'zod'
import { AgreementSubmissionReceiptSchema } from '~~/shared/types/agreement-submission'
import { agreementSubmissionTargetSchemas } from '~~/shared/types/schemas/agreement-submission-targets'
import { PositivePostgresBigintIdSchema } from '~~/shared/types/schemas/common'
import type { Database } from '~~/shared/types/database'
import { resolveAgreementScopeContext } from './agreement'
import { persistAgreementSubmissionReceipt } from './agreement-submissions'
import { lockAgreementProfileForUpdate } from './agreement-write-transaction'
import { isAgreementSubmittingProponentAvailable } from './agreement-submitting-proponent'
import { throwIfAgreementFinancialBudgetError } from './agreement-financial-budget-errors'
import { withAuditExecution } from './audit-context'
import { throwApiError } from './api-errors'
import { parseI18n } from './api-validate'
import { authorizeFreshAssignedItem, authorizeWithFreshAuthContext, type AuthContext } from './authorize'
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

export const createExtensionAgreementSubmissionReceipt = (
  extensionKey: string,
  authorize: (db: unknown) => Promise<ReceiptAuthorization>
): GcsExtensionPortalAgreementSubmissionsV1 => ({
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
