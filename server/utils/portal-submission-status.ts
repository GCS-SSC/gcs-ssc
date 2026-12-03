import type { GcsPortalSubmissionStatusInputV1, GcsPortalSubmissionStatusV1 } from '@gcs-ssc/extensions/server'
import type { Transaction } from 'kysely'
import { z } from 'zod'
import type { Database } from '~~/shared/types/database'
import { PositivePostgresBigintIdSchema } from '~~/shared/types/schemas/common'
import { resolveAgreementScopeContext } from './agreement'
import { isAgreementSubmittingProponentAvailable } from './agreement-submitting-proponent'
import { portalAgreementSubmissionSourceSystem } from './extension-agreement-submission-receipt'
import { resolveFundingOpportunityScope } from './funding-case'

const sourceId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/)
const statusInput = z.strictObject({
  kind: z.enum(['claim', 'forecast', 'intake']),
  nativeId: PositivePostgresBigintIdSchema,
  nativeSubmissionId: PositivePostgresBigintIdSchema,
  opportunityOrAgreementId: PositivePostgresBigintIdSchema,
  proponentId: PositivePostgresBigintIdSchema,
  connectionId: sourceId,
  submissionId: sourceId,
  itemId: sourceId,
  sourceSystem: z.string().min(1).max(100).optional()
})

const statusColours = new Map<string, GcsPortalSubmissionStatusV1['colour']>([
  ['#2563eb', 'blue'], ['#16a34a', 'green'], ['#d97706', 'amber'], ['#dc2626', 'red']
])

export const toPortalStatusBadge = ({ en, fr, colour, terminal }: {
  en: string; fr: string; colour: string; terminal: boolean
}): Omit<GcsPortalSubmissionStatusV1, 'statusId'> => ({
  label: { en, fr }, colour: statusColours.get(colour.toLowerCase()) ?? 'neutral', terminal
})

const originalIntakeSource = z.object({
  kind: z.literal('submission'),
  submissionId: sourceId,
  payload: z.object({
    subject: z.literal('application'),
    link: z.object({ contextId: sourceId, proponentId: sourceId, connectionId: sourceId })
  })
})

const readIntakeStatus = async (db: Transaction<Database>, agencyId: string, input: z.output<typeof statusInput>) => {
  const { nativeId, nativeSubmissionId, opportunityOrAgreementId, proponentId, sourceSystem, submissionId, itemId } = input
  if (!sourceSystem || nativeId !== nativeSubmissionId || itemId !== 'application') return null
  if ((await resolveFundingOpportunityScope(db, opportunityOrAgreementId))?.agencyId !== agencyId) return null
  const intake = await db.selectFrom('Funding_Case_Intake_Profile as intake')
    .innerJoin('Applicant_Recipient_Profile as proponent', 'proponent.id', 'intake.egcs_fi_applicantrecipient')
    .select(['intake.egcs_fi_status', 'intake.egcs_fi_sourceexport'])
    .where('intake.id', '=', nativeId).where('intake._deleted', '=', false)
    .where('intake.egcs_fi_fundingopportunity', '=', opportunityOrAgreementId)
    .where('intake.egcs_fi_applicantrecipient', '=', proponentId)
    .where('intake.egcs_fi_sourcesystem', '=', sourceSystem)
    .where('intake.egcs_fi_externalsourceid', '=', submissionId)
    .where('intake.egcs_fi_submissionrevision', 'is not', null)
    .where('proponent._deleted', '=', false).where('proponent.egcs_ar_active', '=', true)
    .where(eb => eb.or([
      eb('proponent.egcs_ar_leadagency', '=', agencyId),
      eb.exists(eb.selectFrom('Funding_Case_Agreement_Applicant_Recipient as link')
        .innerJoin('Funding_Case_Agreement_Profile as agreement', 'agreement.id', 'link.egcs_fc_fundingagreement')
        .innerJoin('Transfer_Payment_Stream as stream', 'stream.id', 'agreement.egcs_fc_transferpaymentstream')
        .innerJoin('Transfer_Payment_Profile as program', 'program.id', 'stream.egcs_tp_transferpaymentprofile')
        .select('link.id').whereRef('link.egcs_fc_applicantrecipient', '=', 'proponent.id')
        .where('program.egcs_tp_agency', '=', agencyId)
        .where('link._deleted', '=', false).where('agreement._deleted', '=', false)
        .where('stream._deleted', '=', false).where('program._deleted', '=', false))
    ])).executeTakeFirst()
  if (!intake) return null
  const original = originalIntakeSource.safeParse(intake.egcs_fi_sourceexport)
  if (!original.success || original.data.submissionId !== submissionId
    || original.data.payload.link.contextId !== opportunityOrAgreementId
    || original.data.payload.link.proponentId !== proponentId
    || original.data.payload.link.connectionId !== input.connectionId) return null
  return intake.egcs_fi_status
}

const originalAgreementSource = z.object({
  applicantRecipientId: PositivePostgresBigintIdSchema,
  portalEvidence: z.object({ source: z.object({ connectionId: sourceId, submissionId: sourceId, itemId: sourceId }) })
})

const readAgreementStatus = async (
  db: Transaction<Database>, { extensionKey, agencyId }: { extensionKey: string; agencyId: string },
  input: z.output<typeof statusInput>
) => {
  const { kind, nativeId, nativeSubmissionId, opportunityOrAgreementId, proponentId, connectionId, submissionId, itemId } = input
  if (kind === 'intake') return null
  if ((await resolveAgreementScopeContext(opportunityOrAgreementId, db))?.agencyId !== agencyId) return null
  const original = await db.selectFrom('Funding_Case_Agreement_Submission as receipt')
    .innerJoin('Funding_Case_Agreement_Submission_Event as event', 'event.egcs_fc_submission', 'receipt.id')
    .select('event.egcs_fc_payload')
    .where('receipt.id', '=', nativeSubmissionId).where('receipt._deleted', '=', false)
    .where('receipt.egcs_fc_fundingagreement', '=', opportunityOrAgreementId)
    .where('receipt.egcs_fc_target', '=', kind).where('receipt.egcs_fc_result', '=', nativeId)
    .where('receipt.egcs_fc_sourcesystem', '=', portalAgreementSubmissionSourceSystem(extensionKey, agencyId, connectionId, itemId))
    .where('receipt.egcs_fc_sourceid', '=', submissionId)
    .where('event.egcs_fc_kind', '=', 'received').where('event.egcs_fc_sourcerevision', '=', '1')
    .where('event._deleted', '=', false).executeTakeFirst()
  const evidence = originalAgreementSource.safeParse(original?.egcs_fc_payload)
  if (!evidence.success || evidence.data.applicantRecipientId !== proponentId
    || evidence.data.portalEvidence.source.connectionId !== connectionId
    || evidence.data.portalEvidence.source.submissionId !== submissionId
    || evidence.data.portalEvidence.source.itemId !== itemId
    || !await isAgreementSubmittingProponentAvailable(db, opportunityOrAgreementId, proponentId)) return null

  const table = kind === 'claim' ? 'Funding_Case_Agreement_Claim' : 'Funding_Case_Agreement_Forecast'
  const target = await db.selectFrom(table).select('egcs_fc_status').where('id', '=', nativeId)
    .where('_deleted', '=', false).where('egcs_fc_fundingagreement', '=', opportunityOrAgreementId)
    .where('egcs_fc_applicantrecipient', '=', proponentId).executeTakeFirst()
  return target?.egcs_fc_status ?? null
}

export const projectPortalSubmissionStatusV1 = async (
  db: Transaction<Database>, scope: { extensionKey: string; agencyId: string }, rawInput: GcsPortalSubmissionStatusInputV1
): Promise<GcsPortalSubmissionStatusV1 | null> => {
  const parsed = statusInput.safeParse(rawInput)
  if (!parsed.success) return null
  const agency = await db.selectFrom('Agency_Profile').select('id')
    .where('id', '=', scope.agencyId).where('egcs_ay_active', '=', true).where('_deleted', '=', false).executeTakeFirst()
  if (!agency) return null
  const statusId = parsed.data.kind === 'intake'
    ? await readIntakeStatus(db, scope.agencyId, parsed.data)
    : await readAgreementStatus(db, scope, parsed.data)
  if (!statusId) return null

  const status = await db.selectFrom('Common_Status')
    .select(['egcs_cn_name_en as en', 'egcs_cn_name_fr as fr', 'egcs_cn_color as colour', 'egcs_cn_terminal as terminal'])
    .where('id', '=', statusId).where('egcs_cn_agency', '=', scope.agencyId)
    .where('_deleted', '=', false).executeTakeFirst()
  return status ? { statusId: String(statusId), ...toPortalStatusBadge(status) } : null
}
