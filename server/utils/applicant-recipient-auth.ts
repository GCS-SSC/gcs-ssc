import type { H3Event } from 'h3'
import type { Kysely, Transaction } from 'kysely'
import type { Database } from '~~/shared/types/database'
import type { Scope } from '~~/shared/utils/scopes'
import type { AbilityAction } from '~~/shared/utils/abilities'
import { badRequest, forbidden, notFound } from '~~/server/utils/api-errors'
import { authorizeFreshAssignedItem, requireFreshAuthContext, type AuthContext } from '~~/server/utils/authorize'
import { getUserAssignmentAgencyScopes } from '~~/server/utils/rbac'
import { isPositivePostgresBigintText } from '~~/shared/utils/database-id'

export interface ApplicantRecipientVisibility {
  hasGlobalAccess: boolean
  agencyIds: string[]
}

export const lockActiveApplicantRecipientIds = async (
  db: Transaction<Database>,
  applicantRecipientIds: string[]
): Promise<boolean> => {
  const uniqueIds = [...new Set(applicantRecipientIds.map(String))].sort()
  if (uniqueIds.length === 0) return true
  if (uniqueIds.some(id => !isPositivePostgresBigintText(id))) return false
  const rows = await db.selectFrom('Applicant_Recipient_Profile').where('id', 'in', uniqueIds)
    .where('_deleted', '=', false)
    .where('egcs_ar_active', '=', true)
    .select('id').orderBy('id').forUpdate().execute()
  return rows.length === uniqueIds.length
}

interface ApplicantRecipientAccess {
  isAssigned: boolean
}

const resolveApplicantRecipientAccess = async (
  context: AuthContext,
  db: Kysely<Database>,
  applicantRecipientIds: string[],
  includeAssignments: boolean
): Promise<Map<string, ApplicantRecipientAccess>> => {
  const uniqueIds = [...new Set(applicantRecipientIds.map(String))]
  if (uniqueIds.length === 0) return new Map()
  if (uniqueIds.some(id => !isPositivePostgresBigintText(id))) return new Map()

  const profiles = await db.selectFrom('Applicant_Recipient_Profile')
    .where('Applicant_Recipient_Profile.id', 'in', uniqueIds)
    .where('Applicant_Recipient_Profile._deleted', '=', false)
    .select('Applicant_Recipient_Profile.id as id').execute()

  let assignedIds = new Set<string>()
  if (includeAssignments) {
    const assignments = await db.selectFrom('user')
      .innerJoin('Common_User', 'Common_User.egcs_cn_authuserid', 'user.id')
      .innerJoin('Common_Entity_Assignment', 'Common_Entity_Assignment.egcs_cn_user', 'Common_User.id')
      .innerJoin('Common_Entity', join => join
        .onRef('Common_Entity.id', '=', 'Common_Entity_Assignment.egcs_cn_entityid')
        .onRef('Common_Entity.egcs_cn_entitytype', '=', 'Common_Entity_Assignment.egcs_cn_entitytype'))
      .where('user.id', '=', context.userId)
      .where('user._deleted', '=', false)
      .where('Common_User._deleted', '=', false)
      .where('Common_Entity._deleted', '=', false)
      .where('Common_Entity_Assignment.egcs_cn_entitytype', '=', 'applicantrecipient')
      .where('Common_Entity_Assignment.egcs_cn_entityid', 'in', uniqueIds)
      .where('Common_Entity_Assignment._deleted', '=', false)
      .select('Common_Entity_Assignment.egcs_cn_entityid as entity_id')
      .execute()
    assignedIds = new Set(assignments.map(row => String(row.entity_id)))
  }

  return new Map(profiles.map(row => [String(row.id), {
    isAssigned: assignedIds.has(String(row.id))
  }]))
}

const allowsApplicantRecipientAction = (
  visibility: ApplicantRecipientVisibility,
  access: ApplicantRecipientAccess | undefined,
  action: AbilityAction
): boolean => access !== undefined
  && (visibility.hasGlobalAccess || visibility.agencyIds.length > 0)
  && (action === 'read' || access.isAssigned)

export const resolveApplicantRecipientVisibility = async (
  context: AuthContext,
  action: AbilityAction,
  db: Kysely<Database>
): Promise<ApplicantRecipientVisibility> => {
  if (context.userAbilities.authorize('applicant_recipient', action, { type: 'global' })) {
    return { hasGlobalAccess: true, agencyIds: [] }
  }
  const assignedScopes = await getUserAssignmentAgencyScopes(context.userId, db)
  return {
    hasGlobalAccess: false,
    agencyIds: [...new Set(assignedScopes.map(scope => scope.agencyId).filter(agencyId =>
      context.userAbilities.authorize('applicant_recipient', action, { type: 'agency', agencyId })
    ))]
  }
}

export const listApplicantRecipientContributionAgencies = async (
  context: AuthContext,
  action: AbilityAction,
  db: Kysely<Database>
): Promise<Array<{ id: string; nameEn: string; nameFr: string }>> => {
  const visibility = await resolveApplicantRecipientVisibility(context, action, db)
  if (!visibility.hasGlobalAccess && visibility.agencyIds.length === 0) return []

  let query = db.selectFrom('Agency_Profile')
    .where('_deleted', '=', false)
    .where('egcs_ay_active', '=', true)
  if (!visibility.hasGlobalAccess) query = query.where('id', 'in', visibility.agencyIds)
  const rows = await query.select(['id', 'egcs_ay_name_en', 'egcs_ay_name_fr'])
    .orderBy('id', 'asc').execute()
  return rows.map(row => ({
    id: String(row.id),
    nameEn: row.egcs_ay_name_en,
    nameFr: row.egcs_ay_name_fr
  }))
}

export const resolveApplicantRecipientOwnerFacts = async (
  context: AuthContext,
  applicantRecipientId: string,
  action: AbilityAction,
  db: Kysely<Database>
): Promise<{ scopes: Scope[]; hasRelationship: boolean }> => {
  const global = { type: 'global' } as const
  const [access, agencyScopes] = await Promise.all([
    resolveApplicantRecipientAccess(context, db, [applicantRecipientId], action !== 'read'),
    context.userAbilities.authorize('applicant_recipient', action, global)
      ? []
      : getUserAssignmentAgencyScopes(context.userId, db)
  ])
  const target = access.get(String(applicantRecipientId))
  return {
    scopes: [global, ...agencyScopes.map(({ agencyId }) => ({ type: 'agency' as const, agencyId }))],
    hasRelationship: target !== undefined && (action === 'read' || target.isAssigned)
  }
}

export const canAccessApplicantRecipient = async (
  context: AuthContext,
  applicantRecipientId: string,
  action: AbilityAction,
  db: Kysely<Database>
): Promise<boolean> => {
  const [access, visibility] = await Promise.all([
    resolveApplicantRecipientAccess(context, db, [applicantRecipientId], action !== 'read'),
    resolveApplicantRecipientVisibility(context, action, db)
  ])
  return allowsApplicantRecipientAction(visibility, access.get(String(applicantRecipientId)), action)
}

export const canAccessApplicantRecipientIds = async (
  context: AuthContext,
  applicantRecipientIds: string[],
  action: AbilityAction,
  db: Kysely<Database>
): Promise<boolean> => {
  const [access, visibility] = await Promise.all([
    resolveApplicantRecipientAccess(context, db, applicantRecipientIds, action !== 'read'),
    resolveApplicantRecipientVisibility(context, action, db)
  ])
  return applicantRecipientIds.every(id => allowsApplicantRecipientAction(visibility, access.get(String(id)), action))
}

export const resolveApplicantRecipientMutationPermissions = async (
  context: AuthContext,
  applicantRecipientIds: string[],
  db: Kysely<Database>
): Promise<Map<string, { canRead: boolean; canCreate: boolean; canUpdate: boolean; canDelete: boolean; canCreateRole: boolean; canUpdateRole: boolean; canDeleteRole: boolean }>> => {
  const [access, readVisibility, createVisibility, updateVisibility, deleteVisibility] = await Promise.all([
    resolveApplicantRecipientAccess(context, db, applicantRecipientIds, true),
    resolveApplicantRecipientVisibility(context, 'read', db),
    resolveApplicantRecipientVisibility(context, 'create', db),
    resolveApplicantRecipientVisibility(context, 'update', db),
    resolveApplicantRecipientVisibility(context, 'delete', db)
  ])
  return new Map(applicantRecipientIds.map(id => {
    const itemAccess = access.get(String(id))
    return [String(id), {
      canCreateRole: createVisibility.hasGlobalAccess || createVisibility.agencyIds.length > 0,
      canUpdateRole: updateVisibility.hasGlobalAccess || updateVisibility.agencyIds.length > 0,
      canDeleteRole: deleteVisibility.hasGlobalAccess || deleteVisibility.agencyIds.length > 0,
      canRead: allowsApplicantRecipientAction(readVisibility, itemAccess, 'read'),
      canCreate: allowsApplicantRecipientAction(createVisibility, itemAccess, 'create'),
      canUpdate: allowsApplicantRecipientAction(updateVisibility, itemAccess, 'update'),
      canDelete: allowsApplicantRecipientAction(deleteVisibility, itemAccess, 'delete')
    }]
  }))
}

export const resolveApplicantRecipientAuthorization = async (
  context: AuthContext,
  applicantRecipientId: string,
  action: AbilityAction,
  db: Kysely<Database>
) => await canAccessApplicantRecipient(context, applicantRecipientId, action, db)
  ? { bypass: true as const }
  : { denied: true as const }

export const executeFreshAuthorizedApplicantRecipientWrite = async <T>(
  event: H3Event,
  db: Kysely<Database>,
  applicantRecipientId: string,
  action: AbilityAction,
  callback: (trx: Transaction<Database>, context: AuthContext) => Promise<T>,
  relationship?: { agencyId: string; otherProponentId: string }
): Promise<T> => {
  if (relationship) {
    return await db.transaction().execute(async trx => {
      const context = await requireFreshAuthContext(event, trx)
      await trx.selectFrom('Agency_Profile').where('id', '=', relationship.agencyId)
        .select('id').forShare().executeTakeFirst()
      const profiles = await trx.selectFrom('Applicant_Recipient_Profile')
        .where('id', 'in', [applicantRecipientId, relationship.otherProponentId]).where('_deleted', '=', false)
        .select('id').orderBy('id').forUpdate().execute()
      if (!profiles.some(profile => profile.id === applicantRecipientId)) {
        return await notFound(event, 'APPLICANT_RECIPIENT_PROFILE_NOT_FOUND', 'apiErrors.applicant_recipient.profile_not_found')
      }
      await authorizeFreshAssignedItem(event, trx, context, 'applicantrecipient', applicantRecipientId, action)
      return await callback(trx, context)
    })
  }
  class LeadAgencyChanged extends Error {}
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const hint = await db.selectFrom('Applicant_Recipient_Profile')
      .where('id', '=', applicantRecipientId)
      .where('_deleted', '=', false)
      .select('egcs_ar_leadagency')
      .executeTakeFirst()
    if (!hint) return await notFound(event, 'APPLICANT_RECIPIENT_PROFILE_NOT_FOUND', 'apiErrors.applicant_recipient.profile_not_found')
    try {
      return await db.transaction().execute(async trx => {
        const context = await requireFreshAuthContext(event, trx)
        if (hint.egcs_ar_leadagency) {
          const agency = await trx.selectFrom('Agency_Profile')
            .where('id', '=', hint.egcs_ar_leadagency)
            .where('_deleted', '=', false)
            .select('id')
            .forShare()
            .executeTakeFirst()
          if (!agency) return await forbidden(event)
        }
        const profile = await trx.selectFrom('Applicant_Recipient_Profile').where('id', '=', applicantRecipientId)
          .where('_deleted', '=', false).select(['id', 'egcs_ar_leadagency']).forUpdate().executeTakeFirst()
        if (!profile) return await notFound(event, 'APPLICANT_RECIPIENT_PROFILE_NOT_FOUND', 'apiErrors.applicant_recipient.profile_not_found')
        if (profile.egcs_ar_leadagency !== hint.egcs_ar_leadagency) throw new LeadAgencyChanged()
        await authorizeFreshAssignedItem(event, trx, context, 'applicantrecipient', applicantRecipientId, action)
        return await callback(trx, context)
      })
    } catch (error) {
      if (!(error instanceof LeadAgencyChanged)) throw error
      if (attempt === 2) {
        return await badRequest(event, 'APPLICANT_RECIPIENT_LEAD_AGENCY_CHANGED', 'apiErrors.request.invalid_status')
      }
    }
  }
  return await badRequest(event, 'APPLICANT_RECIPIENT_LEAD_AGENCY_CHANGED', 'apiErrors.request.invalid_status')
}
