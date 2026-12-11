import { z } from 'zod'
import { sql, type Kysely } from 'kysely'
import type { H3Event } from 'h3'
import type { Database } from '~~/shared/types/database'
import { PaginationSchema, PositivePostgresBigintIdSchema } from '~~/shared/types/schemas'
import { authorize, resolveAnyAgency } from '~~/server/auth/authorize'
import { notFound } from './api-errors'
import { escapeLikePattern } from './sql-like'
import { authorizeTransferPaymentProfileResource } from './transfer-payment-route-authorization'

const AgencyLookupContextBaseSchema = z.object({
  permission_action: z.enum(['create', 'update']).default('create'),
  transfer_payment_id: PositivePostgresBigintIdSchema.optional()
})
type AgencyLookupContext = z.infer<typeof AgencyLookupContextBaseSchema>

const requireUpdateTarget = (query: AgencyLookupContext, context: z.RefinementCtx) => {
  if (query.permission_action === 'update' && query.transfer_payment_id === undefined) {
    context.addIssue({ code: 'custom', path: ['transfer_payment_id'], message: 'validation.required' })
  }
}

export const TransferPaymentAgencyLookupQuerySchema = AgencyLookupContextBaseSchema.superRefine(requireUpdateTarget)
export const TransferPaymentAgencyLookupListQuerySchema = AgencyLookupContextBaseSchema
  .extend(PaginationSchema.shape)
  .superRefine(requireUpdateTarget)

export const resolveTransferPaymentAgencyLookupIds = async (
  event: H3Event,
  query: AgencyLookupContext,
  selectedAgencyId?: string
): Promise<string[] | null> => {
  if (query.permission_action === 'update') {
    if (query.transfer_payment_id === undefined) return []
    const access = await authorizeTransferPaymentProfileResource(event, 'update', query.transfer_payment_id)
    if (!access) {
      return await notFound(event, 'TRANSFER_PAYMENT_PROFILE_NOT_FOUND', 'apiErrors.transfer_payment.profile_not_found')
    }
    return [access.agencyId]
  }

  if (selectedAgencyId !== undefined) {
    await authorize(event, 'transfer_payment', 'create', { type: 'agency', agencyId: selectedAgencyId })
    return [selectedAgencyId]
  }

  const access = await authorize(event, 'transfer_payment', 'create', resolveAnyAgency(event.context.$db))
  return access.hasGlobalAccess === true ? null : access.agencyIds ?? []
}

export const transferPaymentAgencyLookupQuery = (db: Kysely<Database>, agencyIds: string[] | null) => {
  let query = db.selectFrom('Agency_Profile').where('_deleted', '=', false)
  if (agencyIds !== null) {
    query = agencyIds.length > 0 ? query.where('id', 'in', agencyIds) : query.where(sql<boolean>`false`)
  }
  return query
}

const listTransferPaymentAgencyLookupsInSnapshot = async (
  db: Kysely<Database>,
  agencyIds: string[] | null,
  queryInput: z.infer<typeof TransferPaymentAgencyLookupListQuerySchema>
) => {
  const { page, limit, search } = queryInput
  let query = transferPaymentAgencyLookupQuery(db, agencyIds)
  if (search) {
    const pattern = `%${escapeLikePattern(search)}%`
    query = query.where(eb => eb.or([
      eb('egcs_ay_name_en', 'ilike', pattern),
      eb('egcs_ay_name_fr', 'ilike', pattern),
      eb(sql<string>`CAST(${sql.ref('id')} AS TEXT)`, 'ilike', pattern)
    ]))
  }
  const [items, count] = await Promise.all([
    query.select(['id', 'egcs_ay_name_en', 'egcs_ay_name_fr']).orderBy('id', 'asc')
      .limit(limit).offset((page - 1) * limit).execute(),
    query.select(eb => eb.fn.count('id').as('total')).executeTakeFirstOrThrow()
  ])
  return { items: items.map(item => ({ ...item, id: String(item.id) })), total: Number(count.total), page, limit }
}

export const listTransferPaymentAgencyLookups = async (
  db: Kysely<Database>,
  agencyIds: string[] | null,
  query: z.infer<typeof TransferPaymentAgencyLookupListQuerySchema>
) => await db.transaction().setIsolationLevel('repeatable read').setAccessMode('read only')
  .execute(trx => listTransferPaymentAgencyLookupsInSnapshot(trx, agencyIds, query))

export const listAuthorizedTransferPaymentAgencyLookups = async (
  event: H3Event,
  query: z.infer<typeof TransferPaymentAgencyLookupListQuerySchema>
) => {
  const agencyIds = await resolveTransferPaymentAgencyLookupIds(event, query)
  return await listTransferPaymentAgencyLookups(event.context.$db, agencyIds, query)
}

export const getAuthorizedTransferPaymentAgencyLookup = async (
  event: H3Event,
  query: z.infer<typeof TransferPaymentAgencyLookupQuerySchema>,
  agencyId: string
) => {
  const agencyIds = await resolveTransferPaymentAgencyLookupIds(event, query, agencyId)
  const agency = await transferPaymentAgencyLookupQuery(event.context.$db, agencyIds)
    .where('id', '=', agencyId)
    .select(['id', 'egcs_ay_name_en', 'egcs_ay_name_fr'])
    .executeTakeFirst()
  return agency ? { ...agency, id: String(agency.id) } : await notFound(event, 'AGENCY_NOT_FOUND', 'apiErrors.agency.not_found')
}
