import { createHash } from 'node:crypto'
import { createGcsExtensionUserError, type GcsPortalAdminAgencySnapshotV1, type GcsPortalAgencyContextOptionsV1, type GcsPortalAgencyContextPageRequestV1, type GcsPortalAgencyContextPageV1, type GcsPortalAgencyRecordV1 } from '@gcs-ssc/extensions/server'
import { sql, type Kysely, type Transaction } from 'kysely'
import { z } from 'zod'
import { readAssignedAgencyCustomFieldDefinitions } from '~~/server/database/stream-custom-field-definitions'
import type { Database } from '~~/shared/types/database'
import { isPositivePostgresBigintText } from '~~/shared/utils/database-id'
import { buildAgreementScope, buildAgreementStreamScope, canAccessAgreement } from './agreement'
import { hasSuccessfulInitialAgreementApproval } from './agreement-approval-submission'
import { canAccessApplicantRecipientIds } from './applicant-recipient-auth'
import type { AuthContext } from '~~/server/auth/authorize'
import { resolveFundingCaseScope } from './funding-case'
import { projectFundingOpportunityForPortal } from './funding-case-exchange'
import { toPortalStatusBadge } from './portal-submission-status'
import { isPortalAdminTitle, readPortalAgencyBudgetYears, toPortalAdminFinancialContext } from './portal-agency-financial-context'

const MAX_ADMIN_CONTEXTS = 100
const MAX_ADMIN_CONTEXT_BYTES = 4 * 1024 * 1024 - 1024
const pageRequest = z.strictObject({
  limit: z.number().int().min(1).max(100).default(100),
  cursor: z.string().regex(/^[1-9]\d{0,9}:[1-9]\d{0,14}$/).optional()
})
const placementTargets = ['agreement', 'claim', 'forecast'] as const
type ProjectionAuthority = AuthContext | { kind: 'agency_service'; agencyId: string }

const incompleteVisibility = () => createGcsExtensionUserError({
  statusCode: 403, code: 'PORTAL_AGENCY_CONTEXT_FORBIDDEN',
  message: { en: 'Full agency context access is required to reconcile Portal.', fr: 'Un accès complet au contexte de l’organisme est requis pour la réconciliation du Portail.' }
})

const staleScan = () => createGcsExtensionUserError({
  statusCode: 409, code: 'PORTAL_AGENCY_CONTEXT_CHANGED',
  message: { en: 'Agency context changed during the scan. Start a new scan.', fr: 'Le contexte de l’organisme a changé pendant la lecture. Recommencez la lecture.' }
})

type NativeApplications = NonNullable<Extract<GcsPortalAgencyRecordV1, { kind: 'opportunity' }>['context']['nativeApplications']>
const readNativeApplications = async (
  db: Kysely<Database>, auth: AuthContext | null, agencyId: string, opportunityId: string, visibleStatusIds: ReadonlySet<string>
): Promise<NativeApplications> => {
  const rows = await db.selectFrom('Funding_Case_Intake_Profile as intake')
    .innerJoin('Applicant_Recipient_Profile as proponent', 'proponent.id', 'intake.egcs_fi_applicantrecipient')
    .leftJoin('Common_Status as status', join => join.onRef('status.id', '=', 'intake.egcs_fi_status')
      .on('status.egcs_cn_agency', '=', agencyId).on('status._deleted', '=', false))
    .select(['intake.id', 'proponent.id as proponentId', 'intake.egcs_fi_portalsharedat as sharedAt',
      'status.id as statusId', 'status.egcs_cn_name_en as en', 'status.egcs_cn_name_fr as fr',
      'status.egcs_cn_color as colour', 'status.egcs_cn_terminal as terminal'])
    .where('intake.egcs_fi_fundingopportunity', '=', opportunityId)
    .where('intake.egcs_fi_sourcesystem', 'is', null)
    .where('intake.egcs_fi_portalsharedat', 'is not', null).where('intake._deleted', '=', false)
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
    ])).orderBy('intake.id').execute()
  if (auth && rows.length) {
    for (const { id } of rows) {
      const intake = await resolveFundingCaseScope(db, id)
      if (!intake || intake.agencyId !== agencyId || intake.opportunityId !== opportunityId
        || !auth.userAbilities.authorize('funding_case', 'read', intake.scope)) throw incompleteVisibility()
    }
    if (!await canAccessApplicantRecipientIds(auth, rows.map(row => row.proponentId), 'read', db)) throw incompleteVisibility()
  }
  return rows.map(({ id, proponentId, sharedAt, statusId, en, fr, colour, terminal }) => {
    if (!sharedAt) throw staleScan()
    return {
      id, proponentId, sharedAt: sharedAt.toISOString(),
      status: statusId && visibleStatusIds.has(String(statusId)) && en !== null && fr !== null && colour !== null && terminal !== null
        ? toPortalStatusBadge({ en, fr, colour, terminal })
        : null
    }
  })
}

const readSourceRecords = async (db: Kysely<Database>, authority: ProjectionAuthority, agencyId: string, visibleStatusIds: ReadonlySet<string>) => {
  const auth = 'userAbilities' in authority ? authority : null
  const records: GcsPortalAgencyRecordV1[] = []
  const agency = await db.selectFrom('Agency_Profile').select('id')
    .where('id', '=', agencyId).where('egcs_ay_active', '=', true).where('_deleted', '=', false).executeTakeFirst()
  if (!agency) throw incompleteVisibility()
  const programs = await db.selectFrom('Transfer_Payment_Profile')
    .select(['id', 'egcs_tp_name_en as en', 'egcs_tp_name_fr as fr'])
    .where('egcs_tp_agency', '=', agencyId).where('egcs_tp_active', '=', true).where('_deleted', '=', false)
    .orderBy('id').execute()
  const programById = new Map(programs.map(({ id, en, fr }) => [String(id), { id: String(id), title: { en, fr } }]))
  for (const program of programById.values()) {
    if (auth && !auth.userAbilities.authorize('transfer_payment', 'read', {
      type: 'entity', agencyId, path: [{ type: 'transfer_payment', id: program.id }]
    })) throw incompleteVisibility()
    records.push({ kind: 'program', id: `program-${program.id}`, title: program.title })
  }
  if (!programs.length) return records

  const streams = await db.selectFrom('Transfer_Payment_Stream')
    .select(['id', 'egcs_tp_transferpaymentprofile as programId', 'egcs_tp_name_en as en', 'egcs_tp_name_fr as fr',
      'egcs_tp_budgetfundingmode', 'egcs_tp_hidecostcategory', 'egcs_tp_hidecostsubsection'])
    .where('egcs_tp_transferpaymentprofile', 'in', programs.map(program => program.id))
    .where('egcs_tp_active', '=', true).where('_deleted', '=', false).orderBy('id').execute()
  if (!streams.length) return records
  const streamById = new Map(streams.map(stream => [String(stream.id), stream]))
  for (const stream of streams) {
    if (auth && !auth.userAbilities.authorize('transfer_payment', 'read', buildAgreementStreamScope(agencyId, stream.programId, stream.id))) {
      throw incompleteVisibility()
    }
    records.push({ kind: 'stream', id: `stream-${stream.id}`, programId: `program-${stream.programId}`, title: { en: stream.en, fr: stream.fr } })
    for (const target of placementTargets) {
      const definitions = await readAssignedAgencyCustomFieldDefinitions(db, stream.id, target)
      for (const field of definitions.filter(field => field.egcs_tp_active)) {
        records.push({
          kind: 'streamField', id: `stream-field-${field.assignmentId}`, streamId: `stream-${stream.id}`, target,
          title: { en: field.egcs_ay_name_en, fr: field.egcs_ay_name_fr },
          nativeDefinition: z.json().parse(JSON.parse(JSON.stringify(field))),
          definition: {
            fieldId: String(field.id), kind: field.egcs_ay_kind, required: field.egcs_tp_required,
            order: field.egcs_tp_displayorder, multiple: field.egcs_ay_multiple, presentation: field.egcs_ay_presentation,
            discriminator: field.egcs_ay_discriminator,
            minimum: field.egcs_ay_minimum ?? null, maximum: field.egcs_ay_maximum ?? null, decimalPlaces: field.egcs_ay_decimalplaces ?? null,
            structure: z.json().parse(field.egcs_ay_structure ?? null),
            section: field.section
              ? {
                  id: String(field.section.id),
                  title: { en: field.section.egcs_tp_name_en, fr: field.section.egcs_tp_name_fr },
                  order: field.section.egcs_tp_displayorder, beforeEntity: field.section.egcs_tp_beforeentity
                }
              : null,
            options: field.options.filter(option => option.egcs_ay_active).map(option => ({
              id: String(option.id), title: { en: option.egcs_ay_name_en, fr: option.egcs_ay_name_fr },
              category: { en: option.egcs_ay_category_en ?? null, fr: option.egcs_ay_category_fr ?? null }
            }))
          }
        })
      }
    }
  }

  const agreements = await db.selectFrom('Funding_Case_Agreement_Profile as agreement')
    .select(['agreement.id', 'egcs_fc_transferpaymentstream as streamId', 'egcs_fc_agreementnumber as agreementNumber',
      'egcs_fc_title_en as en', 'egcs_fc_title_fr as fr', 'egcs_fc_currency as currency',
      sql<string>`to_char(egcs_fc_authorizedassistancestartdate, 'YYYY-MM-DD')`.as('startsOn'),
      sql<string>`to_char(egcs_fc_authorizedassistanceenddate, 'YYYY-MM-DD')`.as('endsOn')])
    .where('egcs_fc_transferpaymentstream', 'in', streams.map(stream => stream.id))
    .where('agreement._deleted', '=', false).orderBy('agreement.id').execute()
  const projectedProponents = new Set<string>()
  for (const agreement of agreements) {
    const stream = streamById.get(agreement.streamId)
    const program = stream && programById.get(stream.programId)
    if (!stream || !program) throw staleScan()
    if (!await hasSuccessfulInitialAgreementApproval(db, agreement.id)) continue
    if (auth && !await canAccessAgreement(auth, 'read', buildAgreementScope(agencyId, program.id, agreement.streamId, agreement.id), db)) {
      throw incompleteVisibility()
    }
    const proponents = await db.selectFrom('Funding_Case_Agreement_Applicant_Recipient as link')
      .innerJoin('Applicant_Recipient_Profile as proponent', 'proponent.id', 'link.egcs_fc_applicantrecipient')
      .select(['proponent.id', 'proponent.egcs_ar_legalname_en as en', 'proponent.egcs_ar_legalname_fr as fr'])
      .where('link.egcs_fc_fundingagreement', '=', agreement.id).where('link._deleted', '=', false)
      .where('proponent._deleted', '=', false).where('proponent.egcs_ar_active', '=', true)
      .orderBy('proponent.id').execute()
    if (!proponents.length) continue
    if (auth && !await canAccessApplicantRecipientIds(auth, proponents.map(row => row.id), 'read', db)) throw incompleteVisibility()
    for (const { id, en, fr } of proponents) {
      if (projectedProponents.has(id)) continue
      projectedProponents.add(id)
      records.push({ kind: 'proponent', id: `proponent-${id}`, nativeId: id, legalName: { en: en ?? null, fr: fr ?? null } })
    }
    records.push({
      kind: 'agreement', id: `agreement-${agreement.id}`, nativeId: agreement.id,
      context: {
        kind: 'agreement', agreementNumber: agreement.agreementNumber, title: { en: agreement.en, fr: agreement.fr },
        streamId: agreement.streamId, program, streamTitle: { en: stream.en, fr: stream.fr },
        opensAt: `${agreement.startsOn}T00:00:00.000Z`, closesAt: `${agreement.endsOn}T23:59:59.999Z`,
        proponentIds: proponents.map(proponent => proponent.id)
      }
    })
    records.push(...await readPortalAgencyBudgetYears(db, {
      id: agreement.id, agencyId, currency: agreement.currency,
      programOnly: stream.egcs_tp_budgetfundingmode === 'program_only',
      hideCategory: stream.egcs_tp_hidecostcategory, hideSubsection: stream.egcs_tp_hidecostsubsection
    }))
  }

  const opportunities = await db.selectFrom('Funding_Opportunity_Profile')
    .select('id').where('egcs_fo_transferpaymentstream', 'in', streams.map(stream => stream.id))
    .where('_deleted', '=', false).orderBy('id').execute()
  for (const { id } of opportunities) {
    const opportunity = await projectFundingOpportunityForPortal(db, authority, id, { agencyId })
    if (!opportunity) continue
    const nativeApplications = await readNativeApplications(db, auth, agencyId, id, visibleStatusIds)
    records.push({
      kind: 'opportunity', id: `opportunity-${id}`, nativeId: id,
      streamIds: opportunity.streams.filter(stream => streamById.has(stream.id)).map(stream => `stream-${stream.id}`),
      context: {
        kind: 'opportunity', title: { en: opportunity.nameEn, fr: opportunity.nameFr },
        streamId: opportunity.stream.id,
        program: { id: opportunity.program.id, title: { en: opportunity.program.nameEn, fr: opportunity.program.nameFr } },
        streamTitle: { en: opportunity.stream.nameEn, fr: opportunity.stream.nameFr },
        opensAt: `${opportunity.startDate}T00:00:00.000Z`, closesAt: `${opportunity.endDate}T23:59:59.999Z`,
        proponentIds: [],
        ...(nativeApplications.length ? { nativeApplications } : {})
      }
    })
  }
  return records.sort((left, right) => left.id < right.id ? -1 : Number(left.id > right.id))
}

type AdminBoundary = GcsPortalAgencyContextPageV1['admin']

export const buildPortalAdminContextBatch = (records: GcsPortalAgencyRecordV1[], asOf: string, enforceSingleBatch = true) => {
  const contexts: GcsPortalAdminAgencySnapshotV1['contexts'] = []
  const candidates = records.filter(record => record.kind === 'agreement' || record.kind === 'opportunity')
  if (enforceSingleBatch && candidates.length > MAX_ADMIN_CONTEXTS) return { kind: 'unsupported', reason: 'context-limit' } satisfies AdminBoundary
  if (new Set(candidates.map(record => record.nativeId)).size !== candidates.length) {
    return { kind: 'unsupported', reason: 'unsupported-context' } satisfies AdminBoundary
  }
  const yearsByAgreement = new Map<string, Extract<GcsPortalAgencyRecordV1, { kind: 'budgetYear' }>[]>()
  for (const record of records) {
    if (record.kind !== 'budgetYear') continue
    const years = yearsByAgreement.get(record.agreementId) ?? []
    years.push(record)
    yearsByAgreement.set(record.agreementId, years)
  }
  const fieldsByStream = Map.groupBy(records.filter(record => record.kind === 'streamField'), record => record.streamId)
  for (const record of candidates) {
    const context = record.context
    if (!isPositivePostgresBigintText(record.nativeId)
      || ![context.title, context.program.title, context.streamTitle].every(isPortalAdminTitle)
      || !z.iso.datetime().safeParse(context.opensAt).success || !z.iso.datetime().safeParse(context.closesAt).success
      || context.opensAt >= context.closesAt || context.proponentIds.length > 250) {
      return { kind: 'unsupported', reason: 'unsupported-context' } satisfies AdminBoundary
    }
    if (context.kind === 'opportunity') {
      if ((context.nativeApplications?.length ?? 0) > 250
        || context.nativeApplications?.some(application => !isPositivePostgresBigintText(application.id)
          || !isPositivePostgresBigintText(application.proponentId)
          || !z.iso.datetime().safeParse(application.sharedAt).success || (application.status !== null && !isPortalAdminTitle(application.status.label)))) {
        return { kind: 'unsupported', reason: 'unsupported-context' } satisfies AdminBoundary
      }
      contexts.push({ id: record.nativeId, context })
      continue
    }
    const years = yearsByAgreement.get(record.id) ?? []
    const financial = years.flatMap(year => {
      const converted = toPortalAdminFinancialContext(year, asOf)
      return converted ? [converted] : []
    })
    if (!context.agreementNumber.trim() || context.proponentIds.length === 0 || years.length > 12 || financial.length !== years.length
      || new Set(financial.map(year => year.balance.periodStart)).size !== years.length) {
      return { kind: 'unsupported', reason: 'unsupported-context' } satisfies AdminBoundary
    }
    const financialFields = (fieldsByStream.get(`stream-${context.streamId}`) ?? []).flatMap(({ target, title, definition, nativeDefinition }) =>
      target === 'agreement' || nativeDefinition === undefined ? [] : [{ target, title, definition, nativeDefinition }])
    contexts.push({ id: record.nativeId, context: { ...context, financial, ...(financialFields.length ? { financialFields } : {}) } })
  }
  if (enforceSingleBatch && Buffer.byteLength(JSON.stringify(contexts)) > MAX_ADMIN_CONTEXT_BYTES) {
    return { kind: 'unsupported', reason: 'body-limit' } satisfies AdminBoundary
  }
  return { kind: 'single-batch', contexts } as const
}

const readSnapshot = async (db: Transaction<Database>) => {
  const { rows } = await sql<{ snapshot: string; isolation: string }>`
    SELECT pg_current_snapshot()::text AS snapshot, current_setting('transaction_isolation') AS isolation
  `.execute(db)
  const snapshot = rows[0]
  if (snapshot?.isolation !== 'read committed') {
    throw new Error('Portal agency context requires a READ COMMITTED transaction.')
  }
  return snapshot.snapshot
}

export async function projectPortalAgencyContextV1(db: Transaction<Database>, authority: ProjectionAuthority, agencyId: string, page?: undefined, options?: GcsPortalAgencyContextOptionsV1): Promise<GcsPortalAdminAgencySnapshotV1>
export async function projectPortalAgencyContextV1(db: Transaction<Database>, authority: ProjectionAuthority, agencyId: string, page: GcsPortalAgencyContextPageRequestV1, options?: GcsPortalAgencyContextOptionsV1): Promise<GcsPortalAgencyContextPageV1>
// eslint-disable-next-line prefer-arrow/prefer-arrow-functions
export async function projectPortalAgencyContextV1(
  db: Transaction<Database>, authority: ProjectionAuthority, agencyId: string, page?: GcsPortalAgencyContextPageRequestV1,
  options?: GcsPortalAgencyContextOptionsV1
): Promise<GcsPortalAdminAgencySnapshotV1 | GcsPortalAgencyContextPageV1> {
  const authorized = 'userAbilities' in authority
    ? authority.userAbilities.authorize('agency', 'delete', { type: 'agency', agencyId })
    : authority.agencyId === agencyId
  if (!authorized) throw incompleteVisibility()
  const requested = pageRequest.safeParse(page === undefined ? {} : page)
  if (!requested.success) throw createGcsExtensionUserError({
    statusCode: 400, code: 'PORTAL_AGENCY_CONTEXT_PAGE_INVALID',
    message: { en: 'Enter a valid context page or cursor.', fr: 'Saisissez une page ou un curseur de contexte valide.' }
  })

  await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`gcs-ssc:portal-agency-context:v1:${agencyId}`}, 0))`.execute(db)
  const before = await readSnapshot(db)
  const visibleStatusIds = new Set(options?.visibleNativeApplicationStatusIds)
  const records = await readSourceRecords(db, authority, agencyId, visibleStatusIds)
  if (before !== await readSnapshot(db)) throw staleScan()
  const fingerprint = createHash('sha256').update(JSON.stringify([[...visibleStatusIds].sort(), records])).digest('hex')
  const saved = await db.selectFrom('extensions.portal_agency_context_head').selectAll().where('agency_id', '=', agencyId).executeTakeFirst()
  const [revision, offset] = requested.data.cursor?.split(':').map(Number) ?? []
  if (requested.data.cursor && (saved?.fingerprint !== fingerprint || revision !== saved.source_revision
    || offset === undefined || offset >= records.length)) throw staleScan()

  const head = saved?.fingerprint === fingerprint
    ? saved
    : await db.insertInto('extensions.portal_agency_context_head')
        .values({
          agency_id: agencyId, fingerprint,
          source_revision: sql<number>`nextval('extensions.portal_agency_context_revision')::integer`,
          captured_at: sql<Date>`clock_timestamp()`
        }).onConflict(conflict => conflict.column('agency_id').doUpdateSet(eb => ({
          fingerprint: eb.ref('excluded.fingerprint'),
          source_revision: eb.ref('excluded.source_revision'),
          captured_at: eb.ref('excluded.captured_at')
        }))).returningAll().executeTakeFirstOrThrow()

  const sourceRevision = head.source_revision
  const batch = buildPortalAdminContextBatch(records, head.captured_at.toISOString(), page !== undefined)
  if (page === undefined) {
    if (batch.kind === 'single-batch') return { agencyId, sourceRevision, contexts: batch.contexts }
    throw createGcsExtensionUserError({
      statusCode: 409, code: 'PORTAL_AGENCY_CONTEXT_ADMIN_UNSUPPORTED',
      message: { en: 'Portal Admin cannot accept this agency context as one complete batch.', fr: 'L’administration du Portail ne peut pas accepter ce contexte d’organisme en un seul lot complet.' },
      details: [{ path: 'contexts', code: batch.reason,
        message: { en: 'The complete batch is outside the current Admin contract.', fr: 'Le lot complet dépasse le contrat actuel de l’administration.' } }]
    })
  }
  const start = offset ?? 0
  const end = start + requested.data.limit
  return {
    agencyId, sourceRevision, records: records.slice(start, end), retirement: 'absence-after-complete-scan',
    nextCursor: end < records.length ? `${sourceRevision}:${end}` : null,
    admin: batch.kind === 'single-batch' ? { kind: batch.kind, contextCount: batch.contexts.length } : batch
  }
}
