import { withAnonymousAudit } from '@gcs-ssc-portal-portail/audit/kysely'
import type { H3Event } from 'h3'
import type { Kysely, Selectable } from 'kysely'
import {
  createAuthorizationService,
  type GrantFact,
  type PolicyRule,
  type PolicyScope,
  type StaticGrantAction,
  type ExactEntityTarget,
  type AuthorizationResolution
} from '@gcs-ssc/authorization'
import { canonicalizeAuthorizationLockIds } from '~~/server/authorization'
import type { AbilityAction, AuthorizationSubject } from '~~/shared/utils/abilities'
import type { Scope } from '~~/shared/utils/scopes'
import type { AssignableEntityType, Database } from '~~/shared/types/database'
import {
  defineUserAbilities,
  getUserAssignmentAgencyScopes,
  resolveAssignedItemGrant,
  resolveAssignedItemTargetGrant
} from './rbac'
import { forbidden, notFound, unauthorized } from './api-errors'
import { auth } from './auth'
import {
  getActiveStructuralRoleAssignments,
  getActiveStructuralRoles,
  getActiveUserManagementScopes
} from './active-user-scopes'

export interface AuthContext {
  userId: string
  userAbilities: Awaited<ReturnType<typeof defineUserAbilities>>
}

const principalTransactions = new WeakMap<AuthContext, Kysely<Database>>()

export interface FreshAuthorizationOptions {
  lockRoleIds?: string[]
  lockUserIds?: string[]
}

export type TransferPaymentVisibility =
  | { access: 'all' }
  | { access: 'none' }
  | {
    access: 'scoped'
    agencyIds: string[]
    transferPaymentIds: string[]
  }

type RoleRecord = Selectable<Database['role']>

type AuthorizeResolver<T = undefined> = (args: {
  event: H3Event
  context: AuthContext
  subject: AuthorizationSubject
  action: AbilityAction
  db?: Kysely<Database>
}) => Promise<AuthorizationResolution<T>>

export type AuthorizeResult<T = undefined> = AuthContext & {
  data?: T
  scope?: Scope
  agencyIds?: string[]
  hasGlobalAccess?: boolean
}

export interface AgencyAuthorizationAccess {
  agencyIds: string[]
  hasGlobalAccess: boolean
}

type AssignedGrant = NonNullable<Awaited<ReturnType<typeof resolveAssignedItemGrant>>>

const exactScope = (target: ExactEntityTarget): PolicyScope => ({
  type: 'exact',
  keys: [target.entityType, String(target.entityId)]
})

const authorizeExactAssignment = (
  event: H3Event,
  target: ExactEntityTarget<AssignableEntityType>,
  action: AbilityAction,
  loadGrant: (userId: string, transaction?: Kysely<Database>) => Promise<AssignedGrant | null>,
  fresh?: { context: AuthContext; transaction: Kysely<Database> }
): Promise<AuthContext> => {
  const service = createAuthorizationService<
    H3Event, { kind: 'assignment' }, Kysely<Database>, AuthContext, { assignment: GrantFact }, AuthContext
  >({
    rules: { assignment: { kind: 'grant', key: 'assignment', match: 'all' } },
    loadPrincipal: ({ event }) => fresh?.context ?? requireAuthContext(event),
    loadFacts: async ({ principal, source }) => {
      const grant = await loadGrant(principal.userId, source.kind === 'transaction' ? source.transaction : undefined)
      if (!grant) return {}
      return {
        assignment: {
          grants: [{ subject: grant.source, actions: [...grant.actions], scope: exactScope(grant) }],
          subject: 'assignment',
          action,
          scopes: [exactScope(target)]
        }
      }
    },
    deny: ({ event }) => forbidden(event),
    resolveAuthorized: ({ principal }) => principal
  })
  const access = { kind: 'assignment' } as const
  return fresh ? service.authorizeFresh({ event, access, transaction: fresh.transaction }) : service.authorize({ event, access })
}

export const authorizeAssignedItem = (
  event: H3Event,
  entityType: AssignableEntityType,
  entityId: string
): Promise<AuthContext> => authorizeExactAssignment(
  event, { entityType, entityId }, 'read',
  userId => resolveAssignedItemGrant(userId, entityType, entityId, event.context.$db)
)

export const authorizeAssignedTarget = (
  event: H3Event,
  target: ExactEntityTarget<AssignableEntityType>
): Promise<AuthContext> => authorizeExactAssignment(
  event, target, 'read', userId => resolveAssignedItemTargetGrant(userId, target, event.context.$db)
)

export const authorizeFreshAssignedItem = async (
  event: H3Event,
  trx: Kysely<Database>,
  context: AuthContext,
  entityType: AssignableEntityType,
  entityId: string,
  action: AbilityAction = 'update'
): Promise<void> => {
  await authorizeExactAssignment(
    event, { entityType, entityId }, action,
    (userId, transaction) => resolveAssignedItemGrant(userId, entityType, entityId, transaction ?? trx, { lock: true }),
    { context, transaction: trx }
  )
  const { resolveEntityAssignmentOwner } = await import('./entity-assignment')
  const owner = await resolveEntityAssignmentOwner(trx, entityType, entityId)
  if (!owner) return await forbidden(event)
  if (owner.kind === 'applicant_recipient') {
    if (owner.agencyId && (entityType === 'commonreview' || entityType === 'commonrecommendation' || entityType === 'commondatacollection')) {
      return await authorizeOwnerScopes(event, trx, context, 'applicant_recipient', action, [
        { type: 'agency', agencyId: owner.agencyId }
      ])
    }
    const { resolveApplicantRecipientOwnerFacts } = await import('./applicant-recipient-auth')
    const { scopes, hasRelationship } = await resolveApplicantRecipientOwnerFacts(context, owner.applicantRecipientId, action, trx)
    return await authorizeOwnerScopes(event, trx, context, 'applicant_recipient', action, scopes, hasRelationship)
  }
  const { canAccessCreditMemoTargetScopes } = await import('./credit-memo-scope-authority')
  const authorizeMemoScope = async (scope: Scope) => {
    await authorizeOwnerScopes(event, trx, context, 'account_receivable', action, [scope])
    return true
  }
  if (!await canAccessCreditMemoTargetScopes(trx, context, entityType, entityId, action, authorizeMemoScope)) {
    return await forbidden(event)
  }
  if (owner.kind === 'agreement') {
    const { resolveAgreementScopeContext } = await import('./agreement')
    const agreement = await resolveAgreementScopeContext(owner.agreementId, trx)
    if (!agreement) return await forbidden(event)
    return await authorizeOwnerScopes(event, trx, context, owner.subject ?? 'agreement', action, [agreement.scope])
  }
  if (owner.kind === 'transfer_payment_stream') {
    return await authorizeOwnerScopes(event, trx, context, 'transfer_payment', action, [{
      type: 'entity', agencyId: owner.agencyId,
      path: [
        { type: 'transfer_payment', id: owner.transferPaymentId },
        { type: 'transfer_payment_stream', id: owner.streamId }
      ]
    }])
  }
  if (owner.kind === 'funding_case') {
    const { resolveFundingCaseScope } = await import('./funding-case')
    const caseScope = await resolveFundingCaseScope(trx, owner.intakeId)
    if (!caseScope) return await forbidden(event)
    return await authorizeOwnerScopes(event, trx, context, 'funding_case', action, [caseScope.scope])
  }
  await authorizeOwnerScopes(event, trx, context, owner.subject ?? 'agency', action, [
    { type: 'agency', agencyId: owner.agencyId }
  ])
}

export const authorizeFreshAssignedTarget = async (
  event: H3Event,
  trx: Kysely<Database>,
  context: AuthContext,
  target: ExactEntityTarget<AssignableEntityType>
): Promise<void> => {
  await authorizeExactAssignment(
    event, target, 'update',
    (userId, transaction) => resolveAssignedItemTargetGrant(userId, target, transaction ?? trx, { lock: true }),
    { context, transaction: trx }
  )
}

const requireSessionUserId = async (event: H3Event): Promise<string> => {
  if (event.context.$authContext) {
    return event.context.$authContext.userId
  }

  const session = await auth.api.getSession({ headers: event.headers })
  if (!session) {
    return await unauthorized(event)
  }

  return String(session.user.id)
}

const requireActiveUser = async (
  event: H3Event,
  userId: string,
  db: Kysely<Database>
): Promise<void> => {
  const user = await db
    .selectFrom('user')
    .where('id', '=', userId)
    .where('_deleted', '=', false)
    .select('id')
    .executeTakeFirst()

  if (!user) {
    await unauthorized(event)
  }
}

const lockFreshAuthorizationRows = async (
  event: H3Event,
  db: Kysely<Database>,
  userId: string,
  lockUserIds: string[],
  lockRoleIds: string[]
): Promise<void> => {
  const sortedUserIds = canonicalizeAuthorizationLockIds([userId, ...lockUserIds])
  const lockedUsers = await db
    .selectFrom('user')
    .where('id', 'in', sortedUserIds)
    .select(['id', '_deleted'])
    .orderBy('id', 'asc')
    .forUpdate()
    .execute()
  const authenticatedUser = lockedUsers.find(user => String(user.id) === userId)
  if (!authenticatedUser || authenticatedUser._deleted) {
    await unauthorized(event)
  }

  const principalAssignments = await db
    .selectFrom('user_role_assignment')
    .where('user_id', 'in', sortedUserIds)
    .where('_deleted', '=', false)
    .select(['id', 'user_id', 'role_id'])
    .orderBy('user_id', 'asc')
    .orderBy('role_id', 'asc')
    .orderBy('id', 'asc')
    .execute()
  const roleIds = canonicalizeAuthorizationLockIds([
    ...principalAssignments.map(assignment => String(assignment.role_id)),
    ...lockRoleIds
  ])
  if (roleIds.length === 0) {
    return
  }

  await db
    .selectFrom('role')
    .where('id', 'in', roleIds)
    .select('id')
    .orderBy('id', 'asc')
    .forUpdate()
    .execute()
  await db
    .selectFrom('user_role_assignment')
    .where('user_id', 'in', sortedUserIds)
    .where('role_id', 'in', roleIds)
    .where('_deleted', '=', false)
    .select('id')
    .orderBy('user_id', 'asc')
    .orderBy('role_id', 'asc')
    .orderBy('id', 'asc')
    .forUpdate()
    .execute()
  await db
    .selectFrom('role_permission')
    .where('role_id', 'in', roleIds)
    .select('id')
    .orderBy('role_id', 'asc')
    .orderBy('id', 'asc')
    .forUpdate()
    .execute()
  await db
    .selectFrom('role_transfer_payment_scope')
    .where('role_id', 'in', roleIds)
    .select('id')
    .orderBy('role_id', 'asc')
    .orderBy('id', 'asc')
    .forUpdate()
    .execute()
}

export const requireAuthContext = async (event: H3Event): Promise<AuthContext> => {
  if (event.context.$authContext) {
    return event.context.$authContext
  }

  const userId = await withAnonymousAudit(event.context.auditRequestId ?? null, () => requireSessionUserId(event), event.context.accessLogRequest)
  await requireActiveUser(event, userId, event.context.$db)
  event.context.auditActorUserId = userId

  const context = {
    userId,
    userAbilities: await defineUserAbilities(userId, event.context.$db)
  }

  event.context.$authContext = context

  return context
}

export const requireFreshAuthContext = async (
  event: H3Event,
  db: Kysely<Database>,
  options: FreshAuthorizationOptions = {}
): Promise<AuthContext> => {
  const userId = await withAnonymousAudit(event.context.auditRequestId ?? null, () => requireSessionUserId(event), event.context.accessLogRequest)
  await lockFreshAuthorizationRows(
    event,
    db,
    userId,
    options.lockUserIds ?? [],
    options.lockRoleIds ?? []
  )

  const context = { userId, userAbilities: await defineUserAbilities(userId, db) }
  principalTransactions.set(context, db)
  return context
}

export const requireFreshReadAuthContext = async (
  event: H3Event,
  db: Kysely<Database>
): Promise<AuthContext> => {
  const userId = await withAnonymousAudit(event.context.auditRequestId ?? null, () => requireSessionUserId(event), event.context.accessLogRequest)
  await requireActiveUser(event, userId, db)
  const context = { userId, userAbilities: await defineUserAbilities(userId, db) }
  principalTransactions.set(context, db)
  return context
}

type ScopeFacts = {
  scopedGrant: GrantFact
  explicitAccess: boolean
  ownerRelationship: boolean
}

const scopeRule: PolicyRule<ScopeFacts> = {
  kind: 'any',
  rules: [
    { kind: 'grant', key: 'scopedGrant', match: 'any' },
    { kind: 'fact', key: 'explicitAccess' }
  ]
}

const roleGrantFact = (
  context: AuthContext,
  subject: AuthorizationSubject,
  action: StaticGrantAction,
  scopes: Scope[]
): GrantFact => ({
  grants: context.userAbilities.getGrants().map(grant => ({
    subject: grant.subject,
    actions: [grant.action],
    scope: grant.scope
  })),
  subject,
  action,
  scopes
})

type PrincipalSource =
  | { kind: 'request' }
  | { kind: 'locked'; db: Kysely<Database>; options: FreshAuthorizationOptions }
  | { kind: 'prepared'; context: AuthContext; transaction?: Kysely<Database> }

const authorizeWithSource = async <T>(
  event: H3Event,
  principalSource: PrincipalSource,
  subject: AuthorizationSubject,
  check: { kind: 'scope'; action: AbilityAction; scopeOrResolver: Scope | AuthorizeResolver<T> }
    | { kind: 'owner'; action: StaticGrantAction; scopes: Scope[]; hasRelationship: boolean }
): Promise<AuthorizeResult<T>> => {
  let projection: Omit<AuthorizeResult<T>, keyof AuthContext> = {}
  const service = createAuthorizationService<
    H3Event, { kind: 'scope' | 'owner' }, Kysely<Database>, AuthContext, ScopeFacts, AuthorizeResult<T>
  >({
    rules: {
      scope: scopeRule,
      owner: {
        kind: 'all',
        rules: [
          { kind: 'fact', key: 'ownerRelationship' },
          { kind: 'grant', key: 'scopedGrant', match: 'any' }
        ]
      }
    },
    loadPrincipal: ({ event, source }) => {
      if (principalSource.kind === 'prepared') return principalSource.context
      return source.kind === 'transaction' && principalSource.kind === 'locked'
        ? requireFreshAuthContext(event, source.transaction, principalSource.options)
        : requireAuthContext(event)
    },
    loadFacts: async ({ event, principal, source }) => {
      if (check.kind === 'owner') {
        return {
          ownerRelationship: check.hasRelationship,
          scopedGrant: roleGrantFact(principal, subject, check.action, check.scopes)
        }
      }
      const { action, scopeOrResolver } = check
      const resolution = typeof scopeOrResolver === 'function'
        ? await scopeOrResolver({
            event, context: principal, subject, action,
            db: source.kind === 'transaction' ? source.transaction : event.context.$db
          })
        : { scope: scopeOrResolver }

      if ('denied' in resolution) return {}
      if ('agencyIds' in resolution) {
        projection = { agencyIds: resolution.agencyIds, hasGlobalAccess: resolution.hasGlobalAccess }
        return { explicitAccess: resolution.agencyIds.length > 0 || Boolean(resolution.hasGlobalAccess) }
      }
      projection = { data: resolution.data }
      if ('bypass' in resolution) return { explicitAccess: resolution.bypass }
      if ('scope' in resolution) projection.scope = resolution.scope
      return {
        scopedGrant: roleGrantFact(principal, subject, action, 'scopes' in resolution ? resolution.scopes : [resolution.scope])
      }
    },
    deny: ({ event }) => forbidden(event),
    resolveAuthorized: ({ principal, source }) => {
      const result = { ...principal, ...projection }
      if (source.kind === 'transaction') principalTransactions.set(result, source.transaction)
      return result
    }
  })
  const access = { kind: check.kind }
  const transaction = principalSource.kind === 'locked'
    ? principalSource.db
    : principalSource.kind === 'prepared'
      ? principalSource.transaction ?? principalTransactions.get(principalSource.context)
      : event.context.$authContext && principalTransactions.get(event.context.$authContext)
  return transaction
    ? await service.authorizeFresh({ event, access, transaction })
    : await service.authorize({ event, access })
}

export const authorizeWithFreshAuthContext = async <A extends AbilityAction, T = undefined>(
  event: H3Event,
  context: AuthContext,
  subject: AuthorizationSubject,
  action: A,
  scopeOrResolver: Scope | AuthorizeResolver<T>
): Promise<AuthorizeResult<T>> => await authorizeWithSource(
  event, { kind: 'prepared', context }, subject, { kind: 'scope', action, scopeOrResolver }
)

export const authorize = async <A extends AbilityAction, T = undefined>(
  event: H3Event,
  subject: AuthorizationSubject,
  action: A,
  scopeOrResolver: Scope | AuthorizeResolver<T>
): Promise<AuthorizeResult<T>> => await authorizeWithSource(event, { kind: 'request' }, subject, { kind: 'scope', action, scopeOrResolver })

export const authorizeFresh = async <A extends AbilityAction, T = undefined>(
  event: H3Event,
  subject: AuthorizationSubject,
  action: A,
  scopeOrResolver: Scope | AuthorizeResolver<T>,
  db: Kysely<Database>,
  options: FreshAuthorizationOptions = {}
): Promise<AuthorizeResult<T>> => await authorizeWithSource(
  event, { kind: 'locked', db, options }, subject, { kind: 'scope', action, scopeOrResolver }
)

const authorizeOwnerScopes = async (
  event: H3Event,
  transaction: Kysely<Database>,
  context: AuthContext,
  subject: AuthorizationSubject,
  action: AbilityAction,
  scopes: Scope[],
  hasRelationship = true
): Promise<void> => {
  await authorizeWithSource(event, { kind: 'prepared', context, transaction }, subject, {
    kind: 'owner', action, scopes, hasRelationship
  })
}

export const authorizePaymentDebtOverride = async (
  event: H3Event,
  context: AuthContext,
  scope: Scope
): Promise<void> => {
  await authorizeWithSource(event, { kind: 'prepared', context }, 'debt_management', {
    kind: 'owner', action: 'override_payment_debt', scopes: [scope], hasRelationship: true
  })
}

export const resolveAuthorizedAgencyAccess = async <A extends AbilityAction>(
  context: AuthContext,
  subject: AuthorizationSubject,
  action: A,
  db: Kysely<Database>
): Promise<AgencyAuthorizationAccess> => {
  if (context.userAbilities.authorize(subject, action, { type: 'global' })) {
    return { agencyIds: [], hasGlobalAccess: true }
  }

  const scopes = await getUserAssignmentAgencyScopes(context.userId, db)
  const agencyIds = [
    ...new Set(
      scopes
        .filter(scope =>
          context.userAbilities.authorize(subject, action, { type: 'agency', agencyId: scope.agencyId })
        )
        .map(scope => scope.agencyId)
    )
  ]

  return { agencyIds, hasGlobalAccess: false }
}

export const resolveAnyAgency = (db: Kysely<Database>): AuthorizeResolver => {
  return async ({ context, subject, action }) => {
    return await resolveAuthorizedAgencyAccess(context, subject, action, db)
  }
}

export const resolveTransferPaymentVisibility = (
  db: Kysely<Database>
): AuthorizeResolver<TransferPaymentVisibility> => {
  return async ({ context, subject, action }) => {
    if (context.userAbilities.authorize(subject, action, { type: 'global' })) {
      return {
        bypass: true,
        data: { access: 'all' }
      }
    }

    const assignmentScopes = await getUserAssignmentAgencyScopes(context.userId, db)
    const assignmentAgencyIds = [...new Set(assignmentScopes.map(scope => scope.agencyId).filter(Boolean))]

    const agencyIds = assignmentAgencyIds.filter(agencyId =>
      context.userAbilities.authorize(subject, action, { type: 'agency', agencyId })
    )

    const structuralAssignments = await getActiveStructuralRoleAssignments(db, [context.userId])
    const roleScopedProgramIds = [...new Set(structuralAssignments.flatMap(assignment =>
      assignment.scopeType === 'program' && assignment.transferPaymentId != null
        ? [assignment.transferPaymentId]
        : []))]

    if (!agencyIds.length && roleScopedProgramIds.length === 0) {
      return {
        bypass: true,
        data: { access: 'none' }
      }
    }

    let profilesQuery = db
      .selectFrom('Transfer_Payment_Profile')
      .where('Transfer_Payment_Profile._deleted', '=', false)
      .select([
        'Transfer_Payment_Profile.id as id',
        'Transfer_Payment_Profile.egcs_tp_agency as agency_id'
      ])

    if (agencyIds.length > 0 && roleScopedProgramIds.length > 0) {
      profilesQuery = profilesQuery.where(eb => eb.or([
        eb('Transfer_Payment_Profile.egcs_tp_agency', 'in', agencyIds),
        eb('Transfer_Payment_Profile.id', 'in', roleScopedProgramIds)
      ]))
    } else if (agencyIds.length > 0) {
      profilesQuery = profilesQuery.where('Transfer_Payment_Profile.egcs_tp_agency', 'in', agencyIds)
    } else {
      profilesQuery = profilesQuery.where('Transfer_Payment_Profile.id', 'in', roleScopedProgramIds)
    }

    const profiles = await profilesQuery.execute()

    const transferPaymentIds = profiles
      .filter(profile =>
        context.userAbilities.authorize(subject, action, {
          type: 'entity',
          agencyId: String(profile.agency_id),
          path: [{ type: 'transfer_payment', id: String(profile.id) }]
        })
      )
      .map(profile => String(profile.id))

    if (agencyIds.length === 0 && transferPaymentIds.length === 0) {
      return {
        bypass: true,
        data: { access: 'none' }
      }
    }

    return {
      bypass: true,
      data: {
        access: 'scoped',
        agencyIds,
        transferPaymentIds
      }
    }
  }
}

export const resolveRoleScope = (roleId: string, db: Kysely<Database>): AuthorizeResolver<RoleRecord> => {
  return async ({ event, context, subject, action }) => {
    const role = await db
      .selectFrom('role')
      .where('id', '=', roleId)
      .where('role._deleted', '=', false)
      .selectAll()
      .executeTakeFirst()

    if (!role) {
      return await notFound(event, 'ROLE_NOT_FOUND', 'apiErrors.role.not_found')
    }

    const roleAgencyId = role.agency_id ? String(role.agency_id) : null
    const scope: Scope = roleAgencyId === null
      ? { type: 'global' }
      : { type: 'agency', agencyId: roleAgencyId }

    const [structuralRole] = await getActiveStructuralRoles(db, [roleId])
    if (!structuralRole) {
      if (!context.userAbilities.authorize(subject, action, scope)) return await forbidden(event)
      return await notFound(event, 'ROLE_NOT_FOUND', 'apiErrors.role.not_found')
    }

    return { scope, data: role }
  }
}

export const resolveUserScopes = (
  targetUserId: string,
  db: Kysely<Database>,
  options: { allowSelfRead?: boolean; requireAllScopes?: boolean } = { allowSelfRead: true }
): AuthorizeResolver => {
  return async ({ context, action }) => {
    if (action === 'read' && options.allowSelfRead && context.userId === targetUserId) {
      return { bypass: true }
    }

    const resolution = await resolveUserScopeAccess(targetUserId, db, context, action)
    if (options.requireAllScopes && 'scopes' in resolution) {
      const hasEveryScope = resolution.scopes.length > 0
        && resolution.scopes.every(scope => context.userAbilities.authorize('user', action, scope))
      return hasEveryScope ? { bypass: true } : { scopes: [] }
    }
    return resolution
  }
}

const resolveUserScopeAccess = async (
  targetUserId: string,
  db: Kysely<Database>,
  context: AuthContext,
  action: AbilityAction
): Promise<{ bypass: true } | { scopes: Scope[] }> => {
  if (
    context.userAbilities.authorize('user', action, { type: 'global' })
  ) {
    return { bypass: true }
  }

  const [targetScope] = await getActiveUserManagementScopes(db, [targetUserId])
  if (!targetScope) return { scopes: [] }

  const scopes: Scope[] = targetScope.agencyIds.map(agencyId => ({
    type: 'agency',
    agencyId
  }))
  if (targetScope.hasGlobalRole) scopes.unshift({ type: 'global' })

  return { scopes }
}

export const canAuthorizeUserScopes = async (
  targetUserId: string,
  db: Kysely<Database>,
  context: AuthContext,
  action: AbilityAction
): Promise<boolean> => {
  const resolution = await resolveUserScopeAccess(targetUserId, db, context, action)
  if ('bypass' in resolution) {
    return true
  }

  return resolution.scopes.length > 0
    && resolution.scopes.every(scope => context.userAbilities.authorize('user', action, scope))
}
