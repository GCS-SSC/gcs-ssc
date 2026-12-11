import type { H3Event } from 'h3'
import { sql } from 'kysely'
import { z } from 'zod'
import { authorizeCollectionGrants, authorizeProgramCollection } from '~~/server/auth/collection-grants'
import { getValidatedQueryI18n } from '~~/server/utils/api-validate'
import { escapeLikePattern } from '~~/server/utils/sql-like'
import { PaginationSchema, PositivePostgresBigintIdSchema } from '~~/shared/types/schemas'

const intakeListQuerySchema = PaginationSchema.extend({ egcs_fi_fundingopportunity: PositivePostgresBigintIdSchema.optional() })

export const listFundingCaseIntakes = async (event: H3Event) => {
  const readGrants = await authorizeCollectionGrants(event, { subject: 'funding_case', action: 'read' })
  const { page, limit, search, egcs_fi_fundingopportunity: opportunityId } = await getValidatedQueryI18n(event, intakeListQuerySchema)
  if (readGrants.length === 0) {
    return { items: [], total: 0, stats: { total: 0 }, page, limit }
  }
  const hasGlobalRead = readGrants.some(grant => grant.scope.type === 'global')
  const agencyIds = readGrants.flatMap(grant => grant.scope.type === 'agency' ? [grant.scope.agencyId] : [])
  const programScopes = readGrants.flatMap(grant => grant.scope.type === 'program' ? [grant.scope] : [])
  let query = event.context.$db.selectFrom('Funding_Case_Intake_Profile')
    .innerJoin('Funding_Opportunity_Profile', 'Funding_Opportunity_Profile.id', 'Funding_Case_Intake_Profile.egcs_fi_fundingopportunity')
    .innerJoin('Applicant_Recipient_Profile', 'Applicant_Recipient_Profile.id', 'Funding_Case_Intake_Profile.egcs_fi_applicantrecipient')
    .innerJoin('Transfer_Payment_Stream', 'Transfer_Payment_Stream.id', 'Funding_Opportunity_Profile.egcs_fo_transferpaymentstream')
    .innerJoin('Transfer_Payment_Profile', 'Transfer_Payment_Profile.id', 'Transfer_Payment_Stream.egcs_tp_transferpaymentprofile')
    .innerJoin('Agency_Profile', 'Agency_Profile.id', 'Transfer_Payment_Profile.egcs_tp_agency')
    .where('Funding_Case_Intake_Profile._deleted', '=', false)
    .where('Funding_Opportunity_Profile._deleted', '=', false)
    .where('Applicant_Recipient_Profile._deleted', '=', false)
    .where('Transfer_Payment_Stream._deleted', '=', false)
    .where('Transfer_Payment_Profile._deleted', '=', false)
    .where('Agency_Profile._deleted', '=', false)
  if (!hasGlobalRead) {
    query = query.where(eb => eb.or([
      ...(agencyIds.length ? [eb('Transfer_Payment_Profile.egcs_tp_agency', 'in', agencyIds)] : []),
      ...programScopes.map(scope => eb.and([
        eb('Transfer_Payment_Profile.egcs_tp_agency', '=', scope.agencyId),
        eb('Transfer_Payment_Profile.id', '=', scope.transferPaymentId)
      ]))
    ]))
  }
  if (opportunityId) query = query.where('Funding_Case_Intake_Profile.egcs_fi_fundingopportunity', '=', String(opportunityId))
  if (search) {
    const pattern = `%${escapeLikePattern(search)}%`
    query = query.where(eb => eb.or([
      eb(sql<string>`CAST(${sql.ref('Funding_Case_Intake_Profile.id')} AS TEXT)`, 'like', pattern),
      eb(sql<string>`CAST(${sql.ref('Funding_Case_Intake_Profile.egcs_fi_applicationid')} AS TEXT)`, 'like', pattern),
      eb('Funding_Case_Intake_Profile.egcs_fi_externalsourceid', 'ilike', pattern)
    ]))
  }
  const [items, countResult] = await Promise.all([
    query.select([
      'Funding_Case_Intake_Profile.id', 'egcs_fi_applicationid', 'egcs_fi_externalsourceid', 'egcs_fi_fundingopportunity',
      'egcs_fi_applicantrecipient', 'egcs_fi_status',
      'Funding_Opportunity_Profile.egcs_fo_name_en as opportunity_name_en',
      'Funding_Opportunity_Profile.egcs_fo_name_fr as opportunity_name_fr',
      'Applicant_Recipient_Profile.egcs_ar_legalname_en as proponent_name_en',
      'Applicant_Recipient_Profile.egcs_ar_legalname_fr as proponent_name_fr'
    ])
      .orderBy('Funding_Case_Intake_Profile.id', 'desc')
      .limit(limit).offset((page - 1) * limit).execute(),
    query.select(eb => eb.fn.count('Funding_Case_Intake_Profile.id').as('total')).executeTakeFirst()
  ])
  const total = Number(countResult?.total || 0)
  return {
    items,
    total, stats: { total }, page, limit
  }
}

export const listFundingOpportunities = async (event: H3Event) => {
  const db = event.context.$db
  const readGrants = await authorizeCollectionGrants(event, { subject: 'transfer_payment', action: 'read' })
  const { page, limit, search } = await getValidatedQueryI18n(event, PaginationSchema)
  if (readGrants.length === 0) {
    return { items: [], total: 0, stats: { total: 0 }, page, limit }
  }
  const hasGlobalRead = readGrants.some(grant => grant.scope.type === 'global')
  const agencyIds = readGrants.flatMap(grant => grant.scope.type === 'agency' ? [grant.scope.agencyId] : [])
  const programScopes = readGrants.flatMap(grant => grant.scope.type === 'program' ? [grant.scope] : [])
  let query = db.selectFrom('Funding_Opportunity_Profile')
    .innerJoin('Transfer_Payment_Stream', 'Transfer_Payment_Stream.id', 'Funding_Opportunity_Profile.egcs_fo_transferpaymentstream')
    .innerJoin('Transfer_Payment_Profile', 'Transfer_Payment_Profile.id', 'Transfer_Payment_Stream.egcs_tp_transferpaymentprofile')
    .innerJoin('Agency_Profile', 'Agency_Profile.id', 'Transfer_Payment_Profile.egcs_tp_agency')
    .where('Agency_Profile._deleted', '=', false)
    .where('Funding_Opportunity_Profile._deleted', '=', false)
    .where('Transfer_Payment_Stream._deleted', '=', false)
    .where('Transfer_Payment_Profile._deleted', '=', false)
  if (!hasGlobalRead) {
    query = query.where(eb => eb.or([
      ...(agencyIds.length ? [eb('Transfer_Payment_Profile.egcs_tp_agency', 'in', agencyIds)] : []),
      ...programScopes.map(scope => eb.and([
        eb('Transfer_Payment_Profile.egcs_tp_agency', '=', scope.agencyId),
        eb('Transfer_Payment_Profile.id', '=', scope.transferPaymentId)
      ]))
    ]))
  }
  if (search) {
    const pattern = `%${escapeLikePattern(search)}%`
    query = query.where(eb => eb.or([
      eb('Funding_Opportunity_Profile.egcs_fo_name_en', 'ilike', pattern),
      eb('Funding_Opportunity_Profile.egcs_fo_name_fr', 'ilike', pattern)
    ]))
  }
  const [pageRows, countResult] = await Promise.all([
    query.select([
      'Funding_Opportunity_Profile.id', 'egcs_fo_transferpaymentstream',
      sql<string>`to_char(egcs_fo_datestart, 'YYYY-MM-DD')`.as('egcs_fo_datestart'),
      sql<string>`to_char(egcs_fo_dateend, 'YYYY-MM-DD')`.as('egcs_fo_dateend'),
      'egcs_fo_name_en', 'egcs_fo_name_fr', 'egcs_fo_objective_en', 'egcs_fo_objective_fr',
      'egcs_fo_applicationschema', 'egcs_fo_status', 'Funding_Opportunity_Profile._deleted'
    ])
      .orderBy('Funding_Opportunity_Profile.id', 'desc')
      .limit(limit).offset((page - 1) * limit).execute(),
    query.select(eb => eb.fn.count('Funding_Opportunity_Profile.id').as('total')).executeTakeFirst()
  ])
  const links = pageRows.length
    ? await db.selectFrom('Funding_Opportunity_Stream')
        .innerJoin('Transfer_Payment_Stream', 'Transfer_Payment_Stream.id', 'Funding_Opportunity_Stream.egcs_fo_transferpaymentstream')
        .select(['Funding_Opportunity_Stream.egcs_fo_fundingopportunity as opportunity_id', 'Transfer_Payment_Stream.id',
          'Transfer_Payment_Stream.egcs_tp_name_en as name_en', 'Transfer_Payment_Stream.egcs_tp_name_fr as name_fr'])
        .where('Funding_Opportunity_Stream.egcs_fo_fundingopportunity', 'in', pageRows.map(row => String(row.id)))
        .where('Funding_Opportunity_Stream._deleted', '=', false).execute()
    : []
  return {
    items: pageRows.map(row => {
      const streams = links.filter(link => String(link.opportunity_id) === String(row.id))
        .map(link => ({ id: String(link.id), name_en: link.name_en, name_fr: link.name_fr }))
        .sort((a, b) => a.id === String(row.egcs_fo_transferpaymentstream)
          ? -1
          : b.id === String(row.egcs_fo_transferpaymentstream)
            ? 1
            : a.id.localeCompare(b.id, undefined, { numeric: true }))
      return { ...row, egcs_fo_transferpaymentstreams: streams.map(stream => stream.id), streams }
    }),
    total: Number(countResult?.total || 0), stats: { total: Number(countResult?.total || 0) }, page, limit
  }
}

const intakeOpportunityOptionsQuerySchema = PaginationSchema.extend({ ids: z.union([
  PositivePostgresBigintIdSchema, z.array(PositivePostgresBigintIdSchema).max(100)
]).optional() })

export const listIntakeOpportunityOptions = async (event: H3Event) => {
  const canCreateInProgram = await authorizeProgramCollection(event, 'funding_case')
  const { page, limit, search, ids } = await getValidatedQueryI18n(event, intakeOpportunityOptionsQuerySchema)
  const selectedIds = ids ? (Array.isArray(ids) ? ids : [ids]).map(String) : []
  const rows = await event.context.$db.selectFrom('Funding_Opportunity_Profile')
    .innerJoin('Transfer_Payment_Stream', 'Transfer_Payment_Stream.id', 'Funding_Opportunity_Profile.egcs_fo_transferpaymentstream')
    .innerJoin('Transfer_Payment_Profile', 'Transfer_Payment_Profile.id', 'Transfer_Payment_Stream.egcs_tp_transferpaymentprofile')
    .innerJoin('Agency_Profile', 'Agency_Profile.id', 'Transfer_Payment_Profile.egcs_tp_agency')
    .innerJoin('Common_Status', 'Common_Status.id', 'Funding_Opportunity_Profile.egcs_fo_status')
    .select([
      'Funding_Opportunity_Profile.id', 'egcs_fo_name_en as label_en', 'egcs_fo_name_fr as label_fr',
      'Transfer_Payment_Stream.id as stream_id', 'Transfer_Payment_Profile.id as program_id',
      'Agency_Profile.id as agency_id'
    ])
    .where('Funding_Opportunity_Profile._deleted', '=', false)
    .where(eb => eb.or([
      eb.and([
        eb('Common_Status.egcs_cn_isdraft', '=', false),
        eb('Common_Status.egcs_cn_readonly', '=', false),
        eb('Common_Status.egcs_cn_terminal', '=', false),
        eb('Common_Status._deleted', '=', false),
        eb('Common_Status.egcs_cn_agency', '=', eb.ref('Agency_Profile.id')),
        eb('Funding_Opportunity_Profile.egcs_fo_datestart', '<=', sql<Date>`CURRENT_DATE`),
        eb('Funding_Opportunity_Profile.egcs_fo_dateend', '>=', sql<Date>`CURRENT_DATE`)
      ]),
      ...(selectedIds.length ? [eb('Funding_Opportunity_Profile.id', 'in', selectedIds)] : [])
    ]))
    .where('Transfer_Payment_Stream._deleted', '=', false)
    .where('Transfer_Payment_Profile._deleted', '=', false)
    .where('Agency_Profile._deleted', '=', false)
    .orderBy('Funding_Opportunity_Profile.egcs_fo_name_en').execute()
  const visible = rows.filter(row => (!selectedIds.length || selectedIds.includes(String(row.id)))
    && canCreateInProgram(String(row.agency_id), String(row.program_id)))
    .filter(row => !search || [row.label_en, row.label_fr].some(value => value.toLocaleLowerCase().includes(search.toLocaleLowerCase())))
  return { items: visible.slice((page - 1) * limit, page * limit)
    .map(({ agency_id: _agencyId, program_id: _programId, stream_id: _streamId, ...row }) => row),
  total: visible.length, page, limit }
}

const opportunityStreamOptionsQuerySchema = PaginationSchema.extend({ ids: z.union([
  PositivePostgresBigintIdSchema, z.array(PositivePostgresBigintIdSchema).max(100)
]).optional(), program_id: PositivePostgresBigintIdSchema.optional(), group_by: z.literal('program').optional() })

export const listOpportunityStreamOptions = async (event: H3Event) => {
  const canCreateInProgram = await authorizeProgramCollection(event, 'transfer_payment')
  const { page, limit, search, ids, program_id: programId, group_by: groupBy } = await getValidatedQueryI18n(event, opportunityStreamOptionsQuerySchema)
  const selectedIds = ids ? (Array.isArray(ids) ? ids : [ids]).map(String) : []
  const rows = await event.context.$db.selectFrom('Transfer_Payment_Stream')
    .innerJoin('Transfer_Payment_Profile', 'Transfer_Payment_Profile.id', 'Transfer_Payment_Stream.egcs_tp_transferpaymentprofile')
    .innerJoin('Agency_Profile', 'Agency_Profile.id', 'Transfer_Payment_Profile.egcs_tp_agency')
    .select([
      'Transfer_Payment_Stream.id', 'Transfer_Payment_Stream.egcs_tp_name_en as label_en',
      'Transfer_Payment_Stream.egcs_tp_name_fr as label_fr',
      'Transfer_Payment_Profile.egcs_tp_name_en as program_name_en',
      'Transfer_Payment_Profile.egcs_tp_name_fr as program_name_fr',
      'Transfer_Payment_Profile.id as program_id', 'Agency_Profile.id as agency_id'
    ])
    .where('Transfer_Payment_Stream._deleted', '=', false)
    .where('Transfer_Payment_Stream.egcs_tp_active', '=', true)
    .where('Transfer_Payment_Profile._deleted', '=', false)
    .where('Transfer_Payment_Profile.egcs_tp_active', '=', true)
    .where('Agency_Profile._deleted', '=', false)
    .where('Agency_Profile.egcs_ay_active', '=', true)
    .orderBy('Transfer_Payment_Stream.egcs_tp_name_en').execute()
  const eligible = rows.filter(row => canCreateInProgram(String(row.agency_id), String(row.program_id)))
  if (groupBy === 'program') {
    const programs = [...new Map(eligible.map(row => [String(row.program_id), {
      id: String(row.program_id), label_en: row.program_name_en, label_fr: row.program_name_fr
    }])).values()]
      .filter(row => (!selectedIds.length || selectedIds.includes(row.id))
        && (!search || [row.label_en, row.label_fr].some(value => value.toLocaleLowerCase().includes(search.toLocaleLowerCase()))))
    return { items: programs.slice((page - 1) * limit, page * limit), total: programs.length, page, limit }
  }
  const visible = eligible.filter(row => (!programId || String(row.program_id) === String(programId))
    && (!selectedIds.length || selectedIds.includes(String(row.id))))
    .filter(row => !search || [row.label_en, row.label_fr].some(value => value.toLocaleLowerCase().includes(search.toLocaleLowerCase())))
  return { items: visible.slice((page - 1) * limit, page * limit)
    .map(({ agency_id: _agencyId, program_name_en: _programNameEn, program_name_fr: _programNameFr, ...row }) => row),
  total: visible.length, page, limit }
}
