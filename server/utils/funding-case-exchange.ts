import { isDeepStrictEqual } from 'node:util'
import { createError } from 'h3'
import { sql, type Kysely, type Transaction } from 'kysely'
import { z } from 'zod'
import type { GcsExtensionFundingCaseIntakeReceiptResult } from '@gcs-ssc/extensions/server'
import type { Database } from '~~/shared/types/database'
import { PositivePostgresBigintIdSchema } from '~~/shared/types/schemas/common'
import type { AuthContext } from '~~/server/auth/authorize'
import { resolveAssignedItemGrant } from '~~/server/auth/rbac'
import { FundingCaseIntakeRevisionSchema } from '~~/shared/types/schemas/funding-opportunity-intake'
import { canAccessApplicantRecipient } from './applicant-recipient-auth'
import { BusinessStatusViolation, lockAgencyDraftStatus } from './business-status-runtime'
import { lockAssignableGroup } from './groups'
import { createPrimaryEntityAssignment } from './entity-assignment'
import { lockIntakeAssignee } from './funding-opportunity-intake-assignment'
import { resolveFundingOpportunityScope } from './funding-case'
import { getFundingOpportunityStatus, isFundingOpportunityIntakeEligible } from './funding-opportunity-status'

const object = z.record(z.string(), z.json())
const sourceText = (max: number) => z.string().trim().min(1).max(max)

export const ExternalFundingCaseIntakeInputSchema = z.object({
  intakeId: PositivePostgresBigintIdSchema.optional(),
  opportunityId: PositivePostgresBigintIdSchema,
  applicantRecipientId: PositivePostgresBigintIdSchema,
  groupId: PositivePostgresBigintIdSchema,
  applicationId: PositivePostgresBigintIdSchema,
  application: object,
  sourceSystem: sourceText(100),
  sourceSubmissionId: sourceText(255),
  sourceExport: object
}).strict()

const ReceiptInputSchema = ExternalFundingCaseIntakeInputSchema.extend({
  opportunityId: PositivePostgresBigintIdSchema.nullable(),
  applicantRecipientId: PositivePostgresBigintIdSchema.nullable(),
  groupId: PositivePostgresBigintIdSchema.nullable(),
  revision: FundingCaseIntakeRevisionSchema,
  expectedRevision: FundingCaseIntakeRevisionSchema.optional()
})

type ReceiptRevision = { revision: number; expectedRevision?: number }
type ExchangeAuthority = { kind: 'actor'; auth: AuthContext } | { kind: 'agency_service'; agencyId: string }
type ExchangeScope = { agencyId?: string; streamId?: string }

export const receiveFundingCaseIntake = async (
  trx: Transaction<Database>, authority: ExchangeAuthority, rawInput: unknown, routeScope: ExchangeScope
): Promise<GcsExtensionFundingCaseIntakeReceiptResult> => {
  const input = ReceiptInputSchema.parse(rawInput)
  if (input.opportunityId === null || input.applicantRecipientId === null) return { status: 'mapping_pending' }
  const { revision, expectedRevision, ...mapping } = input
  const result = await createFundingCaseIntakeEvidence(trx, authority, {
    ...mapping, opportunityId: input.opportunityId, applicantRecipientId: input.applicantRecipientId, groupId: input.groupId
  }, routeScope, { revision, expectedRevision })
  switch (result.status) {
    case 'recipient_unavailable': return { status: 'mapping_pending' }
    case 'group_unavailable': return { status: 'group_pending' }
    case 'draft_status_unavailable': return { status: 'submitted_status_unavailable' }
    case 'created':
    case 'already_imported':
    case 'resubmitted': return { status: result.status, intakeId: result.intakeId, revision }
    default: return { status: result.status }
  }
}

export type ExternalFundingCaseIntakeInput = z.input<typeof ExternalFundingCaseIntakeInputSchema>
export type ExternalFundingCaseIntakeResult =
  | { status: 'created'; intakeId: string; draftStatusId: string }
  | { status: 'already_imported'; intakeId: string }
  | { status: 'opportunity_unavailable' | 'recipient_unavailable' | 'group_unavailable' | 'intake_id_conflict' | 'source_conflict' | 'application_id_conflict' | 'draft_status_unavailable' }

type ExchangeResult = ExternalFundingCaseIntakeResult
  | { status: 'resubmitted'; intakeId: string }
  | { status: 'revision_conflict' }
  | { status: 'submitted_status_unavailable' }

const denied = (): never => {
  throw createError({ statusCode: 403, message: 'Funding case exchange is forbidden.',
    data: { code: 'FUNDING_CASE_EXCHANGE_FORBIDDEN' } })
}

export const createExternalFundingCaseIntake = async (
  trx: Transaction<Database>, auth: AuthContext, rawInput: ExternalFundingCaseIntakeInput,
  routeScope: { agencyId?: string; streamId?: string }
): Promise<ExternalFundingCaseIntakeResult> => await createLegacyIntake(
  trx, { kind: 'actor', auth }, rawInput, routeScope
)

export const createScheduledFundingCaseIntake = async (
  trx: Transaction<Database>, agencyId: string, rawInput: ExternalFundingCaseIntakeInput
): Promise<ExternalFundingCaseIntakeResult> => await createLegacyIntake(
  trx, { kind: 'agency_service', agencyId }, rawInput, { agencyId }
)

const createLegacyIntake = async (
  trx: Transaction<Database>, authority: ExchangeAuthority, input: ExternalFundingCaseIntakeInput,
  routeScope: ExchangeScope
): Promise<ExternalFundingCaseIntakeResult> => {
  const result = await createFundingCaseIntakeEvidence(trx, authority, ExternalFundingCaseIntakeInputSchema.parse(input), routeScope)
  if (result.status === 'resubmitted' || result.status === 'revision_conflict' || result.status === 'submitted_status_unavailable') {
    throw new Error('Legacy Intake creation cannot process revisions.')
  }
  return result
}

type IntakeEvidenceInput = Omit<ExternalFundingCaseIntakeInput, 'groupId'> & { groupId: string | null }

const createFundingCaseIntakeEvidence = async (
  trx: Transaction<Database>, authority: ExchangeAuthority, input: IntakeEvidenceInput,
  routeScope: ExchangeScope, receipt?: ReceiptRevision
): Promise<ExchangeResult> => {
  const opportunityId = String(input.opportunityId)
  const intakeId = input.intakeId === undefined ? undefined : String(input.intakeId)
  const applicantRecipientId = String(input.applicantRecipientId)
  const useOpportunityAssignment = receipt !== undefined && authority.kind === 'agency_service'
  const applicationId = String(input.applicationId)
  const scope = await resolveFundingOpportunityScope(trx, opportunityId)
  if (!scope || (authority.kind === 'agency_service' && authority.agencyId !== scope.agencyId)
    || (routeScope.agencyId && routeScope.agencyId !== scope.agencyId)
    || (routeScope.streamId && !scope.streamIds.includes(routeScope.streamId))) {
    return { status: 'opportunity_unavailable' }
  }
  if (authority.kind === 'actor' && !authority.auth.userAbilities.authorize('funding_case', 'create', scope.scope)) denied()
  const opportunity = await trx.selectFrom('Funding_Opportunity_Profile')
    .select(['egcs_fo_status', 'egcs_fo_intakegroup', 'egcs_fo_intakeuser'])
    .select(sql<boolean>`CURRENT_DATE BETWEEN egcs_fo_datestart AND egcs_fo_dateend`.as('in_window'))
    .where('id', '=', opportunityId).where('_deleted', '=', false)
    .forUpdate().executeTakeFirst()
  if (!opportunity) return { status: 'opportunity_unavailable' }
  const lockedScope = await resolveFundingOpportunityScope(trx, opportunityId)
  if (!lockedScope || (authority.kind === 'agency_service' && authority.agencyId !== lockedScope.agencyId)
    || (routeScope.agencyId && routeScope.agencyId !== lockedScope.agencyId)
    || (routeScope.streamId && !lockedScope.streamIds.includes(routeScope.streamId))) {
    return { status: 'opportunity_unavailable' }
  }
  if (authority.kind === 'actor' && !authority.auth.userAbilities.authorize('funding_case', 'create', lockedScope.scope)) denied()

  await sql`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify([input.sourceSystem, input.sourceSubmissionId])}::text, 0))`.execute(trx)
  const intakeQuery = trx.selectFrom('Funding_Case_Intake_Profile')
    .select(['id', 'egcs_fi_applicationid', 'egcs_fi_fundingopportunity', 'egcs_fi_applicantrecipient', 'egcs_fi_status',
      'egcs_fi_sourcesystem', 'egcs_fi_externalsourceid', 'egcs_fi_sourceexport',
      'egcs_fi_submissionrevision', 'egcs_fi_submissionhistory', 'egcs_fi_return', 'egcs_fi_application', '_deleted'])
  const existing = await (intakeId
    ? intakeQuery.where('id', '=', intakeId)
    : intakeQuery.where('egcs_fi_sourcesystem', '=', input.sourceSystem)
        .where('egcs_fi_externalsourceid', '=', input.sourceSubmissionId)).forUpdate().executeTakeFirst()
  const existingRevision = existing?.egcs_fi_submissionrevision
  const savedAssignment = existingRevision == null
    ? undefined
    : z.object({ groupId: z.string().nullable() }).safeParse(existing?.egcs_fi_submissionhistory[String(existingRevision)])
  const userId = useOpportunityAssignment && !existing ? opportunity.egcs_fo_intakeuser : null
  const groupId = useOpportunityAssignment
    ? existing ? savedAssignment?.data?.groupId ?? null : userId ? null : opportunity.egcs_fo_intakegroup ?? input.groupId
    : input.groupId
  const receiptSnapshot = receipt && {
    application: input.application,
    sourceExport: input.sourceExport,
    groupId,
    expectedRevision: receipt.expectedRevision ?? null
  }
  const conflict = intakeId ? 'intake_id_conflict' : 'source_conflict'
  if (intakeId && !existing) return { status: 'intake_id_conflict' }
  if (existing) {
    if (String(existing.egcs_fi_applicationid) !== applicationId
      || String(existing.egcs_fi_fundingopportunity) !== opportunityId
      || String(existing.egcs_fi_applicantrecipient) !== applicantRecipientId
      || existing.egcs_fi_sourcesystem !== input.sourceSystem
      || existing.egcs_fi_externalsourceid !== input.sourceSubmissionId) return { status: conflict }
    if (!receipt || !receiptSnapshot) {
      return isDeepStrictEqual(existing.egcs_fi_sourceexport, input.sourceExport)
        ? { status: 'already_imported', intakeId: String(existing.id) }
        : { status: conflict }
    }
    const saved = existing.egcs_fi_submissionhistory[String(receipt.revision)]
    if (saved !== undefined) {
      const parsed = z.object({
        application: object, sourceExport: object, groupId: z.string().nullable(),
        expectedRevision: FundingCaseIntakeRevisionSchema.nullable()
      }).parse(saved)
      return isDeepStrictEqual(parsed, receiptSnapshot)
        ? { status: 'already_imported', intakeId: String(existing.id) }
        : { status: conflict }
    }
    const current = existing.egcs_fi_submissionrevision
    if (current === null) return { status: conflict }
    const original = existing.egcs_fi_submissionhistory[String(current)]
    if (typeof original !== 'object' || !original || Array.isArray(original) || original.groupId !== groupId) {
      return { status: conflict }
    }
    if (existing._deleted || !existing.egcs_fi_return || current !== receipt.expectedRevision
      || receipt.revision <= current) return { status: 'revision_conflict' }
    const currentStatus = await trx.selectFrom('Common_Status').select(['egcs_cn_readonly', 'egcs_cn_terminal'])
      .where('id', '=', String(existing.egcs_fi_status)).where('_deleted', '=', false).forShare().executeTakeFirst()
    if (!currentStatus || currentStatus.egcs_cn_readonly || currentStatus.egcs_cn_terminal) {
      return { status: 'revision_conflict' }
    }
    if (authority.kind === 'actor'
      && (!authority.auth.userAbilities.authorize('funding_case', 'update', lockedScope.scope)
        || !await resolveAssignedItemGrant(authority.auth.userId, 'fundingcaseintake', String(existing.id), trx, { lock: true }))) denied()
  } else if (receipt?.expectedRevision !== undefined) {
    return { status: 'revision_conflict' }
  }
  const opportunityStatus = await getFundingOpportunityStatus(trx, String(opportunity.egcs_fo_status), lockedScope.agencyId)
  if (!existing && (!isFundingOpportunityIntakeEligible(opportunityStatus) || !opportunity.in_window)) {
    return { status: 'opportunity_unavailable' }
  }
  const recipient = await trx.selectFrom('Applicant_Recipient_Profile').select(['id', 'egcs_ar_leadagency', 'egcs_ar_active'])
    .where('id', '=', applicantRecipientId).where('_deleted', '=', false).forShare().executeTakeFirst()
  const recipientVisible = authority.kind === 'actor'
    ? await canAccessApplicantRecipient(authority.auth, applicantRecipientId, 'read', trx)
    : Boolean(recipient?.egcs_ar_active && (String(recipient.egcs_ar_leadagency) === authority.agencyId
      || await trx.selectFrom('Funding_Case_Agreement_Applicant_Recipient as link')
        .innerJoin('Funding_Case_Agreement_Profile as agreement', 'agreement.id', 'link.egcs_fc_fundingagreement')
        .innerJoin('Transfer_Payment_Stream as stream', 'stream.id', 'agreement.egcs_fc_transferpaymentstream')
        .innerJoin('Transfer_Payment_Profile as program', 'program.id', 'stream.egcs_tp_transferpaymentprofile')
        .select('link.id').where('link.egcs_fc_applicantrecipient', '=', applicantRecipientId)
        .where('program.egcs_tp_agency', '=', authority.agencyId)
        .where('link._deleted', '=', false).where('agreement._deleted', '=', false)
        .where('stream._deleted', '=', false).where('program._deleted', '=', false)
        .forShare(['link', 'agreement', 'stream', 'program']).executeTakeFirst()))
  if (!recipient || !recipientVisible || (receipt && !recipient.egcs_ar_active)) {
    return { status: 'recipient_unavailable' }
  }
  if (!existing) {
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`funding-case-intake-application:${applicationId}`}::text, 0))`.execute(trx)
    const occupied = await trx.selectFrom('Funding_Case_Intake_Profile').select('id')
      .where('egcs_fi_applicationid', '=', applicationId).where('_deleted', '=', false).executeTakeFirst()
    if (occupied) return { status: 'application_id_conflict' }
  }
  if (!existing || !useOpportunityAssignment) {
    const assignable = userId
      ? await lockIntakeAssignee(trx, userId, lockedScope.scope)
      : groupId !== null && await lockAssignableGroup(trx, groupId, lockedScope.agencyId)
    if (!assignable) return { status: 'group_unavailable' }
  }
  let statusId: string
  if (receipt) {
    const submitted = await trx.selectFrom('Common_Status').select('id')
      .where('egcs_cn_agency', '=', lockedScope.agencyId).where('egcs_cn_isintakesubmitted', '=', true)
      .where('_deleted', '=', false).forShare().executeTakeFirst()
    if (!submitted) return { status: 'submitted_status_unavailable' }
    statusId = String(submitted.id)
  } else {
    try {
      statusId = await lockAgencyDraftStatus(trx, lockedScope.agencyId)
    } catch (error: unknown) {
      if (error instanceof BusinessStatusViolation && error.code === 'BUSINESS_STATUS_NOT_FOUND') {
        return { status: 'draft_status_unavailable' }
      }
      throw error
    }
  }
  const receiptFields = receipt && receiptSnapshot
    ? {
        egcs_fi_submissionrevision: receipt.revision,
        egcs_fi_return: null,
        egcs_fi_submissionhistory: {
          ...existing?.egcs_fi_submissionhistory,
          [receipt.revision]: {
            ...receiptSnapshot, receivedAt: new Date().toISOString(),
            previousReturn: existing?.egcs_fi_return ?? null,
            previousWorkingApplication: existing?.egcs_fi_application ?? null
          }
        }
      }
    : {}
  if (existing) {
    await trx.updateTable('Funding_Case_Intake_Profile').set({
      ...receiptFields, egcs_fi_status: statusId, egcs_fi_application: input.application
    }).where('id', '=', String(existing.id)).execute()
    return { status: 'resubmitted', intakeId: String(existing.id) }
  }
  const intake = await trx.insertInto('Funding_Case_Intake_Profile').values({
    ...receiptFields,
    egcs_fi_applicationid: applicationId,
    egcs_fi_application: input.application,
    egcs_fi_fundingopportunity: opportunityId,
    egcs_fi_applicantrecipient: applicantRecipientId,
    egcs_fi_status: statusId,
    egcs_fi_group: groupId,
    egcs_fi_sourcesystem: input.sourceSystem,
    egcs_fi_externalsourceid: input.sourceSubmissionId,
    egcs_fi_sourceexport: input.sourceExport
  }).returning('id').executeTakeFirstOrThrow()
  if (userId) await createPrimaryEntityAssignment(trx, 'fundingcaseintake', String(intake.id), userId)
  return { status: 'created', intakeId: String(intake.id), draftStatusId: statusId }
}

export const projectFundingOpportunityForPortal = async (
  db: Kysely<Database>, authority: AuthContext | { kind: 'agency_service'; agencyId: string }, opportunityId: string,
  routeScope: { agencyId?: string; streamId?: string },
  options: { includeInactive?: boolean } = {}
) => {
  const scope = await resolveFundingOpportunityScope(db, opportunityId)
  if (!scope || (routeScope.agencyId && routeScope.agencyId !== scope.agencyId)
    || (routeScope.streamId && !scope.streamIds.includes(routeScope.streamId))) return null
  if ('userAbilities' in authority) {
    if (!authority.userAbilities.authorize('transfer_payment', 'update', scope.scope)) denied()
  } else if (scope.agencyId !== authority.agencyId) denied()
  const row = await db.selectFrom('Funding_Opportunity_Profile as opportunity')
    .innerJoin('Transfer_Payment_Stream as stream', 'stream.id', 'opportunity.egcs_fo_transferpaymentstream')
    .innerJoin('Transfer_Payment_Profile as program', 'program.id', 'stream.egcs_tp_transferpaymentprofile')
    .innerJoin('Agency_Profile as agency', 'agency.id', 'program.egcs_tp_agency')
    .select([
      'opportunity.id as opportunity_id', 'opportunity.egcs_fo_name_en', 'opportunity.egcs_fo_name_fr',
      'opportunity.egcs_fo_objective_en', 'opportunity.egcs_fo_objective_fr',
      sql<string>`to_char(opportunity.egcs_fo_datestart, 'YYYY-MM-DD')`.as('start_date'),
      sql<string>`to_char(opportunity.egcs_fo_dateend, 'YYYY-MM-DD')`.as('end_date'),
      'opportunity.egcs_fo_status',
      'stream.id as stream_id', 'stream.egcs_tp_name_en as stream_name_en', 'stream.egcs_tp_name_fr as stream_name_fr',
      'program.id as program_id', 'program.egcs_tp_name_en as program_name_en', 'program.egcs_tp_name_fr as program_name_fr',
      'agency.id as agency_id', 'agency.egcs_ay_name_en as agency_name_en', 'agency.egcs_ay_name_fr as agency_name_fr'
    ])
    .where('opportunity.id', '=', opportunityId).where('opportunity._deleted', '=', false)
    .where('stream._deleted', '=', false).where('program._deleted', '=', false).where('agency._deleted', '=', false)
    .forShare().executeTakeFirst()
  if (!row) return null
  const opportunityStatus = await getFundingOpportunityStatus(db, String(row.egcs_fo_status), scope.agencyId)
  const active = isFundingOpportunityIntakeEligible(opportunityStatus)
  if (!active && !options.includeInactive) return null
  const editable = Boolean(opportunityStatus && !opportunityStatus._deleted
    && !opportunityStatus.egcs_cn_readonly && !opportunityStatus.egcs_cn_terminal)
  const streams = await db.selectFrom('Funding_Opportunity_Stream')
    .innerJoin('Transfer_Payment_Stream', 'Transfer_Payment_Stream.id', 'Funding_Opportunity_Stream.egcs_fo_transferpaymentstream')
    .select(['Transfer_Payment_Stream.id', 'Transfer_Payment_Stream.egcs_tp_name_en as name_en',
      'Transfer_Payment_Stream.egcs_tp_name_fr as name_fr'])
    .where('Funding_Opportunity_Stream.egcs_fo_fundingopportunity', '=', opportunityId)
    .where('Funding_Opportunity_Stream._deleted', '=', false).execute()
  streams.sort((a, b) => String(a.id) === scope.streamId
    ? -1
    : String(b.id) === scope.streamId
      ? 1
      : String(a.id).localeCompare(String(b.id), undefined, { numeric: true }))
  const publicationStream = streams.find(stream => String(stream.id) === (routeScope.streamId ?? scope.streamId))
  if (!publicationStream) return null
  const attachmentTypes = await db.selectFrom('Funding_Opportunity_Attachment_Type as selected')
    .innerJoin('Common_Attachment_Types as type', 'type.id', 'selected.egcs_fo_attachmenttype')
    .select(['type.id', 'type.egcs_cn_name_en', 'type.egcs_cn_name_fr',
      'type.egcs_cn_description_en', 'type.egcs_cn_description_fr'])
    .where('selected.egcs_fo_fundingopportunity', '=', opportunityId)
    .where('selected.egcs_fo_isinternal', '=', false)
    .where('selected._deleted', '=', false)
    .where('type._deleted', '=', false)
    .where('type.egcs_cn_agency', '=', scope.agencyId)
    .orderBy('type.egcs_cn_name_en').execute()
  return {
    sourceSystem: 'gcs-ssc', foreignSystemId: String(row.opportunity_id),
    active, editable,
    opportunityId: String(row.opportunity_id),
    agency: { id: String(row.agency_id), nameEn: row.agency_name_en, nameFr: row.agency_name_fr },
    program: { id: String(row.program_id), nameEn: row.program_name_en, nameFr: row.program_name_fr },
    stream: { id: String(publicationStream.id), nameEn: publicationStream.name_en, nameFr: publicationStream.name_fr },
    streams: streams.map(stream => ({ id: String(stream.id), nameEn: stream.name_en, nameFr: stream.name_fr })),
    nameEn: row.egcs_fo_name_en, nameFr: row.egcs_fo_name_fr,
    objectiveEn: row.egcs_fo_objective_en, objectiveFr: row.egcs_fo_objective_fr,
    attachmentTypes: attachmentTypes.map(type => ({
      id: String(type.id), nameEn: type.egcs_cn_name_en, nameFr: type.egcs_cn_name_fr,
      descriptionEn: type.egcs_cn_description_en, descriptionFr: type.egcs_cn_description_fr
    })),
    startDate: row.start_date, startTime: '00:00:00.000000',
    endDate: row.end_date, endTime: '23:59:59.999999'
  }
}
