import { withAuditExecution } from '@gcs-ssc-portal-portail/audit/kysely'
import type { H3Event } from 'h3'
import {
  authorize,
  authorizeWithFreshAuthContext,
  requireAuthContext,
  requireFreshAuthContext,
  resolveAnyAgency,
  type AuthContext
} from '~~/server/auth/authorize'
import { notFound } from './api-errors'
import { throwIfPublicationConflict } from './publication-errors'
import type { Scope } from '~~/shared/utils/scopes'
import { sql } from 'kysely'
import type { Kysely, Transaction } from 'kysely'
import type { Database } from '~~/shared/types/database'
import { assertAgencyCostCategoryLineItemNotInUse, assertAgencyCostCategoryNotInUse } from './cost-configuration-integrity'
import { isPositivePostgresBigintText } from '~~/shared/utils/database-id'

export type AgencySubentityTable =
  | 'Agency_Address_Type'
  | 'Agency_Agreement_Relationship_Type'
  | 'Agency_Proponent_Relationship_Type'
  | 'Agency_Approval_Behalf_Type'
  | 'Agency_Agreement_Type'
  | 'Agency_Holdback_Basis'
  | 'Agency_Document_Template'
  | 'Agency_Monitor_Type'
  | 'Agency_Fiscal_Year'
  | 'Agency_Applicant_Recipient_Subtype'
  | 'Common_Attachment_Types'

const getAgencySubentityColumn = (tableName: AgencySubentityTable) =>
  tableName === 'Common_Attachment_Types' ? 'egcs_cn_agency' : 'egcs_ay_organizationagency'

export interface AgencyAuthContext {
  userId: string
  userAbilities: AuthContext['userAbilities']
}

type AgencyReadTransaction<T> = (trx: Transaction<Database>) => Promise<T>
type AgencyMutationTransaction<T> = (trx: Transaction<Database>) => Promise<T>

export interface AgencyLineItemContext {
  agencyId: string
  costCategoryId: string
}

export interface AgencyResourceNotFoundContract {
  code: string
  key: string
}

type AgencyResourceAction = 'read' | 'update' | 'delete'

const isDatabaseId = isPositivePostgresBigintText

const authorizeResolvedAgencyResource = async <T extends { agencyId: string }>(
  event: H3Event,
  action: AgencyResourceAction,
  resolve: () => Promise<T | null>,
  missing: AgencyResourceNotFoundContract
): Promise<T> => {
  const authorization = await authorize(event, 'agency', action, async ({ context }) => {
    const resolved = await resolve()
    if (!resolved) return await notFound(event, missing.code, missing.key)

    const scope = { type: 'agency' as const, agencyId: resolved.agencyId }
    if (!context.userAbilities.authorize('agency', action, scope)) {
      return await notFound(event, missing.code, missing.key)
    }

    return { scope, data: resolved }
  })

  return authorization.data!
}

export const authorizeActiveAgencySubentity = async (
  event: H3Event,
  tableName: AgencySubentityTable,
  id: string,
  action: AgencyResourceAction,
  missing: AgencyResourceNotFoundContract
): Promise<{ agencyId: string }> => {
  if (!isDatabaseId(id)) return await notFound(event, missing.code, missing.key)
  return await authorizeResolvedAgencyResource(
    event,
    action,
    async () => {
      const agencyId = await resolveAgencyIdFromSubentityId(tableName, id, event.context.$db)
      return agencyId ? { agencyId } : null
    },
    missing
  )
}

export const authorizeActiveAgencyCostCategory = async (
  event: H3Event,
  id: string,
  action: AgencyResourceAction,
  missing: AgencyResourceNotFoundContract
): Promise<{ agencyId: string }> => {
  if (!isDatabaseId(id)) return await notFound(event, missing.code, missing.key)
  return await authorizeResolvedAgencyResource(
    event,
    action,
    async () => {
      const agencyId = await resolveAgencyIdFromCostCategoryId(id, event.context.$db)
      return agencyId ? { agencyId } : null
    },
    missing
  )
}

export const authorizeActiveAgencyLineItem = async (
  event: H3Event,
  id: string,
  action: AgencyResourceAction,
  missing: AgencyResourceNotFoundContract
): Promise<AgencyLineItemContext> => {
  if (!isDatabaseId(id)) return await notFound(event, missing.code, missing.key)
  return await authorizeResolvedAgencyResource(
    event,
    action,
    async () => await resolveAgencyLineItemContext(id, event.context.$db),
    missing
  )
}

export const requireAgencyAuth = async (event: H3Event): Promise<AgencyAuthContext> => {
  return await requireAuthContext(event)
}

export const assertAuthorize = async (
  event: H3Event,
  subject: 'agency' | 'user' | 'role' | 'transfer_payment',
  action: 'create' | 'read' | 'update' | 'delete',
  scope: Scope
): Promise<AgencyAuthContext> => {
  return await authorize(event, subject, action, scope)
}

export const assertCanReadAgency = async (event: H3Event, agencyId: string): Promise<AgencyAuthContext> => {
  return assertAuthorize(event, 'agency', 'read', { type: 'agency', agencyId })
}

export const assertCanUpdateAgency = async (event: H3Event, agencyId: string): Promise<AgencyAuthContext> => {
  return assertAuthorize(event, 'agency', 'update', { type: 'agency', agencyId })
}

export const assertCanCreateAgency = async (event: H3Event): Promise<AgencyAuthContext> => {
  return assertAuthorize(event, 'agency', 'create', { type: 'global' })
}

export const assertCanViewAgency = async (event: H3Event, agencyId: string): Promise<AgencyAuthContext> => {
  return assertCanReadAgency(event, agencyId)
}

export const assertCanManageAgency = async (event: H3Event, agencyId: string): Promise<AgencyAuthContext> => {
  return assertCanUpdateAgency(event, agencyId)
}

export const assertActiveAgencyProfile = async (event: H3Event, agencyId: string): Promise<void> => {
  if (!isDatabaseId(agencyId)) {
    await notFound(event, 'AGENCY_NOT_FOUND', 'apiErrors.agency.not_found')
    return
  }
  const db = event.context.$db
  const agency = await db
    .selectFrom('Agency_Profile')
    .where('id', '=', agencyId)
    .where('_deleted', '=', false)
    .select('id')
    .executeTakeFirst()

  if (!agency) {
    await notFound(event, 'AGENCY_NOT_FOUND', 'apiErrors.agency.not_found')
  }
}

export const withActiveAgencyReadTransaction = async <T>(
  event: H3Event,
  agencyId: string,
  read: AgencyReadTransaction<T>
): Promise<T> => {
  if (!isDatabaseId(agencyId)) {
    return await notFound(event, 'AGENCY_NOT_FOUND', 'apiErrors.agency.not_found') as T
  }
  return await event.context.$db.transaction().execute(async trx => {
    const authContext = await requireFreshAuthContext(event, trx)
    const agency = await trx
      .selectFrom('Agency_Profile')
      .select('id')
      .where('id', '=', agencyId)
      .where('_deleted', '=', false)
      .forShare()
      .executeTakeFirst()

    if (!agency) {
      return await notFound(event, 'AGENCY_NOT_FOUND', 'apiErrors.agency.not_found')
    }

    await authorizeWithFreshAuthContext(
      event,
      authContext,
      'agency',
      'read',
      { type: 'agency', agencyId }
    )

    return await withAuditExecution({ type: 'agency', agencyId }, () => read(trx))
  })
}

export const withActiveAgencyMutationTransaction = async <T>(
  event: H3Event,
  agencyId: string,
  mutate: AgencyMutationTransaction<T>,
  action: 'update' | 'delete' = 'update'
): Promise<T> => {
  if (!isDatabaseId(agencyId)) {
    return await notFound(event, 'AGENCY_NOT_FOUND', 'apiErrors.agency.not_found') as T
  }
  try {
    return await event.context.$db.transaction().execute(async trx => {
      const authContext = await requireFreshAuthContext(event, trx)
      const agency = await trx
        .selectFrom('Agency_Profile')
        .select('id')
        .where('id', '=', agencyId)
        .where('_deleted', '=', false)
        .forUpdate()
        .executeTakeFirst()

      if (!agency) {
        return await notFound(event, 'AGENCY_NOT_FOUND', 'apiErrors.agency.not_found')
      }

      await authorizeWithFreshAuthContext(
        event,
        authContext,
        'agency',
        action,
        { type: 'agency', agencyId }
      )

      return await withAuditExecution({ type: 'agency', agencyId }, () => mutate(trx))
    })
  } catch (error: unknown) {
    return await throwIfPublicationConflict(event, error)
  }
}

export const withActiveAgencyCostCategoryReadTransaction = async <T>(
  event: H3Event,
  agencyId: string,
  costCategoryId: string,
  read: AgencyReadTransaction<T>
): Promise<T> => {
  return await event.context.$db.transaction().execute(async trx => {
    const authContext = await requireFreshAuthContext(event, trx)
    const agency = await trx
      .selectFrom('Agency_Profile')
      .select('id')
      .where('id', '=', agencyId)
      .where('_deleted', '=', false)
      .forShare()
      .executeTakeFirst()
    if (!agency) {
      return await notFound(event, 'CATEGORY_NOT_FOUND', 'apiErrors.agency.category_not_found')
    }

    const costCategory = await trx
      .selectFrom('Agency_Cost_Category')
      .select('id')
      .where('id', '=', costCategoryId)
      .where('egcs_ay_organizationagency', '=', agencyId)
      .where('_deleted', '=', false)
      .forShare()
      .executeTakeFirst()
    if (!costCategory) {
      return await notFound(event, 'CATEGORY_NOT_FOUND', 'apiErrors.agency.category_not_found')
    }

    await authorizeWithFreshAuthContext(
      event,
      authContext,
      'agency',
      'read',
      { type: 'agency', agencyId }
    )

    return await withAuditExecution({ type: 'agency', agencyId }, () => read(trx))
  })
}

export const withActiveAgencyCostCategoryMutationTransaction = async <T>(
  event: H3Event,
  agencyId: string,
  costCategoryId: string,
  mutate: AgencyMutationTransaction<T>
): Promise<T> => {
  return await event.context.$db.transaction().execute(async trx => {
    const authContext = await requireFreshAuthContext(event, trx)
    const agency = await trx
      .selectFrom('Agency_Profile')
      .select('id')
      .where('id', '=', agencyId)
      .where('_deleted', '=', false)
      .forUpdate()
      .executeTakeFirst()
    if (!agency) {
      return await notFound(event, 'CATEGORY_NOT_FOUND', 'apiErrors.agency.category_not_found')
    }

    const costCategory = await trx
      .selectFrom('Agency_Cost_Category')
      .select('id')
      .where('id', '=', costCategoryId)
      .where('egcs_ay_organizationagency', '=', agencyId)
      .where('_deleted', '=', false)
      .forUpdate()
      .executeTakeFirst()
    if (!costCategory) {
      return await notFound(event, 'CATEGORY_NOT_FOUND', 'apiErrors.agency.category_not_found')
    }

    await authorizeWithFreshAuthContext(
      event,
      authContext,
      'agency',
      'update',
      { type: 'agency', agencyId }
    )
    return await withAuditExecution({ type: 'agency', agencyId }, () => mutate(trx))
  })
}

export const getViewableAgencyIds = async (
  event: H3Event
): Promise<{ hasGlobalAccess: boolean; agencyIds: string[] }> => {
  const result = await authorize(event, 'agency', 'read', resolveAnyAgency(event.context.$db))
  const hasGlobalAccess = Boolean(result.hasGlobalAccess)
  if (hasGlobalAccess) {
    return { hasGlobalAccess: true, agencyIds: [] }
  }
  return { hasGlobalAccess: false, agencyIds: result.agencyIds ?? [] }
}

const resolveAgencyIdFromColumn = async (
  tableName: keyof Database,
  id: string,
  agencyColumn: string,
  db: Kysely<Database>
): Promise<string | null> => {
  const row: Record<string, unknown> | undefined = await db
    .selectFrom(tableName as keyof Database)
    .where('id', '=', id)
    .where('_deleted', '=', false)
    .select(agencyColumn as never)
    .executeTakeFirst()

  if (!row) return null
  const value = row[agencyColumn]
  return value ? String(value) : null
}

const resolveAgencyIdFromJoin = async (
  query: Promise<{ agency_id?: unknown } | undefined>
): Promise<string | null> => {
  const row: { agency_id?: unknown } | undefined = await query
  if (!row?.agency_id) return null
  return String(row.agency_id)
}

export const resolveAgencyIdFromCostCategoryId = async (
  costCategoryId: string,
  db: Kysely<Database>
): Promise<string | null> => {
  return resolveAgencyIdFromJoin(
    db
      .selectFrom('Agency_Cost_Category')
      .innerJoin('Agency_Profile', 'Agency_Profile.id', 'Agency_Cost_Category.egcs_ay_organizationagency')
      .where('Agency_Cost_Category.id', '=', costCategoryId)
      .where('Agency_Cost_Category._deleted', '=', false)
      .where('Agency_Profile._deleted', '=', false)
      .select('Agency_Cost_Category.egcs_ay_organizationagency as agency_id')
      .executeTakeFirst()
  )
}

export const resolveAgencyIdFromLineItemId = async (
  lineItemId: string,
  db: Kysely<Database>
): Promise<string | null> => {
  const context = await resolveAgencyLineItemContext(lineItemId, db)
  if (!context) return null
  return context.agencyId
}

export const resolveAgencyLineItemContext = async (
  lineItemId: string,
  db: Kysely<Database>
): Promise<AgencyLineItemContext | null> => {
  const row = await db
    .selectFrom('Agency_Cost_Category_Line_Item')
    .innerJoin(
      'Agency_Cost_Category',
      'Agency_Cost_Category.id',
      'Agency_Cost_Category_Line_Item.egcs_ay_organizationcostcategory'
    )
    .innerJoin('Agency_Profile', 'Agency_Profile.id', 'Agency_Cost_Category.egcs_ay_organizationagency')
    .where('Agency_Cost_Category_Line_Item.id', '=', lineItemId)
    .where('Agency_Cost_Category_Line_Item._deleted', '=', false)
    .where('Agency_Cost_Category._deleted', '=', false)
    .where('Agency_Profile._deleted', '=', false)
    .select([
      'Agency_Cost_Category.egcs_ay_organizationagency as agency_id',
      'Agency_Cost_Category_Line_Item.egcs_ay_organizationcostcategory as cost_category_id'
    ])
    .executeTakeFirst()

  if (!row) return null
  return {
    agencyId: String(row.agency_id),
    costCategoryId: String(row.cost_category_id)
  }
}

export const resolveAgencyIdFromSubentityId = async (
  tableName: AgencySubentityTable,
  id: string,
  db: Kysely<Database>
): Promise<string | null> => {
  const agencyId = await resolveAgencyIdFromColumn(tableName, id, getAgencySubentityColumn(tableName), db)
  if (!agencyId) return null

  const agency = await db
    .selectFrom('Agency_Profile')
    .select('id')
    .where('id', '=', agencyId)
    .where('_deleted', '=', false)
    .executeTakeFirst()

  return agency ? agencyId : null
}

export const softDeleteActiveAgencySubentity = async (
  event: H3Event,
  trx: Transaction<Database>,
  tableName: AgencySubentityTable,
  id: string,
  agencyId: string,
  beforeDelete?: (trx: Transaction<Database>) => Promise<void>
): Promise<boolean> => {
  const authContext = await requireFreshAuthContext(event, trx)
  const agency = await trx
    .selectFrom('Agency_Profile')
    .select('id')
    .where('id', '=', agencyId)
    .where('_deleted', '=', false)
    .forUpdate()
    .executeTakeFirst()
  if (!agency) return false

  const child = await trx
    .selectFrom(tableName)
    .select('id')
    .where('id', '=', id)
    .where(sql.ref(getAgencySubentityColumn(tableName)), '=', agencyId)
    .where('_deleted', '=', false)
    .forUpdate()
    .executeTakeFirst()
  if (!child) return false

  await authorizeWithFreshAuthContext(
    event,
    authContext,
    'agency',
    'delete',
    { type: 'agency', agencyId }
  )

  await beforeDelete?.(trx)

  const deleted = await trx
    .updateTable(tableName)
    .set({ _deleted: true })
    .where('id', '=', id)
    .where(sql.ref(getAgencySubentityColumn(tableName)), '=', agencyId)
    .where('_deleted', '=', false)
    .returning('id')
    .executeTakeFirst()

  return Boolean(deleted)
}

export const softDeleteActiveAgencyCostCategory = async (
  event: H3Event,
  trx: Transaction<Database>,
  id: string,
  agencyId: string
): Promise<boolean> => {
  const authContext = await requireFreshAuthContext(event, trx)
  const agency = await trx
    .selectFrom('Agency_Profile')
    .select('id')
    .where('id', '=', agencyId)
    .where('_deleted', '=', false)
    .forUpdate()
    .executeTakeFirst()
  if (!agency) return false

  const costCategory = await trx
    .selectFrom('Agency_Cost_Category')
    .select('id')
    .where('id', '=', id)
    .where('egcs_ay_organizationagency', '=', agencyId)
    .where('_deleted', '=', false)
    .forUpdate()
    .executeTakeFirst()
  if (!costCategory) return false

  await authorizeWithFreshAuthContext(
    event,
    authContext,
    'agency',
    'delete',
    { type: 'agency', agencyId }
  )

  await assertAgencyCostCategoryNotInUse(event, trx, id)

  const deleted = await trx
    .updateTable('Agency_Cost_Category')
    .set({ _deleted: true })
    .where('id', '=', id)
    .where('egcs_ay_organizationagency', '=', agencyId)
    .where('_deleted', '=', false)
    .returning('id')
    .executeTakeFirst()

  return Boolean(deleted)
}

export const softDeleteActiveAgencyLineItem = async (
  event: H3Event,
  trx: Transaction<Database>,
  id: string,
  context: AgencyLineItemContext
): Promise<boolean> => {
  const authContext = await requireFreshAuthContext(event, trx)
  const agency = await trx
    .selectFrom('Agency_Profile')
    .select('id')
    .where('id', '=', context.agencyId)
    .where('_deleted', '=', false)
    .forUpdate()
    .executeTakeFirst()
  if (!agency) return false

  const costCategory = await trx
    .selectFrom('Agency_Cost_Category')
    .select('id')
    .where('id', '=', context.costCategoryId)
    .where('egcs_ay_organizationagency', '=', context.agencyId)
    .where('_deleted', '=', false)
    .forUpdate()
    .executeTakeFirst()
  if (!costCategory) return false

  const lineItem = await trx
    .selectFrom('Agency_Cost_Category_Line_Item')
    .select('id')
    .where('id', '=', id)
    .where('egcs_ay_organizationcostcategory', '=', context.costCategoryId)
    .where('_deleted', '=', false)
    .forUpdate()
    .executeTakeFirst()
  if (!lineItem) return false

  await authorizeWithFreshAuthContext(event, authContext, 'agency', 'delete', {
    type: 'agency',
    agencyId: context.agencyId
  })

  await assertAgencyCostCategoryLineItemNotInUse(event, trx, id)

  const deleted = await trx
    .updateTable('Agency_Cost_Category_Line_Item')
    .set({ _deleted: true })
    .where('id', '=', id)
    .where('egcs_ay_organizationcostcategory', '=', context.costCategoryId)
    .where('_deleted', '=', false)
    .returning('id')
    .executeTakeFirst()

  return Boolean(deleted)
}

export const resolveAgencyIdFromTransferPaymentProfileId = async (
  profileId: string,
  db: Kysely<Database>
): Promise<string | null> => {
  return resolveAgencyIdFromColumn('Transfer_Payment_Profile', profileId, 'egcs_tp_agency', db)
}

export const resolveAgencyIdFromTransferPaymentStreamId = async (
  streamId: string,
  db: Kysely<Database>
): Promise<string | null> => {
  return resolveAgencyIdFromJoin(
    db
      .selectFrom('Transfer_Payment_Stream')
      .innerJoin(
        'Transfer_Payment_Profile',
        'Transfer_Payment_Profile.id',
        'Transfer_Payment_Stream.egcs_tp_transferpaymentprofile'
      )
      .where('Transfer_Payment_Stream.id', '=', streamId)
      .where('Transfer_Payment_Stream._deleted', '=', false)
      .where('Transfer_Payment_Profile._deleted', '=', false)
      .select('Transfer_Payment_Profile.egcs_tp_agency as agency_id')
      .executeTakeFirst()
  )
}

export const resolveAgencyIdFromTransferPaymentOutcomeId = async (
  outcomeId: string,
  db: Kysely<Database>
): Promise<string | null> => {
  return resolveAgencyIdFromJoin(
    db
      .selectFrom('Transfer_Payment_Outcome')
      .innerJoin(
        'Transfer_Payment_Profile',
        'Transfer_Payment_Profile.id',
        'Transfer_Payment_Outcome.egcs_tp_transferpaymentprofile'
      )
      .where('Transfer_Payment_Outcome.id', '=', outcomeId)
      .where('Transfer_Payment_Outcome._deleted', '=', false)
      .where('Transfer_Payment_Profile._deleted', '=', false)
      .select('Transfer_Payment_Profile.egcs_tp_agency as agency_id')
      .executeTakeFirst()
  )
}

export const resolveAgencyIdFromTransferPaymentBudgetId = async (
  budgetId: string,
  db: Kysely<Database>
): Promise<string | null> => {
  return resolveAgencyIdFromJoin(
    db
      .selectFrom('Transfer_Payment_Fiscal_Year_Budget')
      .innerJoin(
        'Transfer_Payment_Profile',
        'Transfer_Payment_Profile.id',
        'Transfer_Payment_Fiscal_Year_Budget.egcs_tp_transferpaymentprofile'
      )
      .where('Transfer_Payment_Fiscal_Year_Budget.id', '=', budgetId)
      .where('Transfer_Payment_Fiscal_Year_Budget._deleted', '=', false)
      .where('Transfer_Payment_Profile._deleted', '=', false)
      .select('Transfer_Payment_Profile.egcs_tp_agency as agency_id')
      .executeTakeFirst()
  )
}

export const resolveAgencyIdFromTransferPaymentStreamBudgetId = async (
  streamBudgetId: string,
  db: Kysely<Database>
): Promise<string | null> => {
  return resolveAgencyIdFromJoin(
    db
      .selectFrom('Transfer_Payment_Stream_Budget')
      .innerJoin(
        'Transfer_Payment_Stream',
        'Transfer_Payment_Stream.id',
        'Transfer_Payment_Stream_Budget.egcs_tp_transferpaymentstream'
      )
      .innerJoin(
        'Transfer_Payment_Profile',
        'Transfer_Payment_Profile.id',
        'Transfer_Payment_Stream.egcs_tp_transferpaymentprofile'
      )
      .where('Transfer_Payment_Stream_Budget.id', '=', streamBudgetId)
      .where('Transfer_Payment_Stream_Budget._deleted', '=', false)
      .where('Transfer_Payment_Stream._deleted', '=', false)
      .where('Transfer_Payment_Profile._deleted', '=', false)
      .select('Transfer_Payment_Profile.egcs_tp_agency as agency_id')
      .executeTakeFirst()
  )
}

export const resolveAgencyIdFromTransferPaymentEligibleRecipientId = async (
  eligibleRecipientId: string,
  db: Kysely<Database>
): Promise<string | null> => {
  return resolveAgencyIdFromJoin(
    db
      .selectFrom('Transfer_Payment_Stream_Eligible_Recipient')
      .innerJoin(
        'Transfer_Payment_Stream',
        'Transfer_Payment_Stream.id',
        'Transfer_Payment_Stream_Eligible_Recipient.egcs_tp_transferpaymentstream'
      )
      .innerJoin(
        'Transfer_Payment_Profile',
        'Transfer_Payment_Profile.id',
        'Transfer_Payment_Stream.egcs_tp_transferpaymentprofile'
      )
      .where('Transfer_Payment_Stream_Eligible_Recipient.id', '=', eligibleRecipientId)
      .where('Transfer_Payment_Stream_Eligible_Recipient._deleted', '=', false)
      .where('Transfer_Payment_Stream._deleted', '=', false)
      .where('Transfer_Payment_Profile._deleted', '=', false)
      .select('Transfer_Payment_Profile.egcs_tp_agency as agency_id')
      .executeTakeFirst()
  )
}

export const resolveAgencyIdFromTransferPaymentCostCategoryLineItemId = async (
  lineItemId: string,
  db: Kysely<Database>
): Promise<string | null> => {
  return resolveAgencyIdFromJoin(
    db
      .selectFrom('Transfer_Payment_Stream_Cost_Category_Line_Item')
      .innerJoin(
        'Transfer_Payment_Stream',
        'Transfer_Payment_Stream.id',
        'Transfer_Payment_Stream_Cost_Category_Line_Item.egcs_tp_transferpaymentstream'
      )
      .innerJoin(
        'Transfer_Payment_Profile',
        'Transfer_Payment_Profile.id',
        'Transfer_Payment_Stream.egcs_tp_transferpaymentprofile'
      )
      .where('Transfer_Payment_Stream_Cost_Category_Line_Item.id', '=', lineItemId)
      .where('Transfer_Payment_Stream_Cost_Category_Line_Item._deleted', '=', false)
      .where('Transfer_Payment_Stream._deleted', '=', false)
      .where('Transfer_Payment_Profile._deleted', '=', false)
      .select('Transfer_Payment_Profile.egcs_tp_agency as agency_id')
      .executeTakeFirst()
  )
}

export const resolveAgencyIdFromTransferPaymentPerformanceIndicatorId = async (
  indicatorId: string,
  db: Kysely<Database>
): Promise<string | null> => {
  return resolveAgencyIdFromJoin(
    db
      .selectFrom('Transfer_Payment_Outcome_Performance_Indicator')
      .innerJoin(
        'Transfer_Payment_Outcome',
        'Transfer_Payment_Outcome.id',
        'Transfer_Payment_Outcome_Performance_Indicator.egcs_tp_transferpaymentoutcome'
      )
      .innerJoin(
        'Transfer_Payment_Profile',
        'Transfer_Payment_Profile.id',
        'Transfer_Payment_Outcome.egcs_tp_transferpaymentprofile'
      )
      .where('Transfer_Payment_Outcome_Performance_Indicator.id', '=', indicatorId)
      .where('Transfer_Payment_Outcome_Performance_Indicator._deleted', '=', false)
      .where('Transfer_Payment_Outcome._deleted', '=', false)
      .where('Transfer_Payment_Profile._deleted', '=', false)
      .select('Transfer_Payment_Profile.egcs_tp_agency as agency_id')
      .executeTakeFirst()
  )
}

export const resolveAgencyIdFromTransferPaymentMonitorTypeId = async (
  monitorTypeId: string,
  db: Kysely<Database>
): Promise<string | null> => {
  return resolveAgencyIdFromJoin(
    db
      .selectFrom('Transfer_Payment_Monitor_Type')
      .innerJoin(
        'Transfer_Payment_Stream',
        'Transfer_Payment_Stream.id',
        'Transfer_Payment_Monitor_Type.egcs_tp_transferpaymentstream'
      )
      .innerJoin(
        'Transfer_Payment_Profile',
        'Transfer_Payment_Profile.id',
        'Transfer_Payment_Stream.egcs_tp_transferpaymentprofile'
      )
      .where('Transfer_Payment_Monitor_Type.id', '=', monitorTypeId)
      .where('Transfer_Payment_Monitor_Type._deleted', '=', false)
      .where('Transfer_Payment_Stream._deleted', '=', false)
      .where('Transfer_Payment_Profile._deleted', '=', false)
      .select('Transfer_Payment_Profile.egcs_tp_agency as agency_id')
      .executeTakeFirst()
  )
}
