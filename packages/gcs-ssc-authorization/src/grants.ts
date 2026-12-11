/* eslint-disable jsdoc/require-jsdoc -- Grant types and evaluator methods are documented by their explicit authorization vocabulary. */
import { grantAllows } from 'gcs-common-authorization'
import type { AuthorizationAction, StaticGrantAction } from './actions.ts'
import type { AuthorizationSubject, RoleAbilitySubject } from './abilities.ts'
import { isRoleAbility, ROLE_PERMISSION_SUBJECTS } from './abilities.ts'
import { canSubjectManageAssignments, isAbilityAllowedForRoleScope } from './role-scopes.ts'
import type { AuthorizationScope, RoleScope } from './scopes.ts'
import { isAuthorizationScopeCovered } from './scopes.ts'

export type StaticAuthorizationGrantSource = 'role'

export type StaticAuthorizationGrant = {
  source: StaticAuthorizationGrantSource
  action: StaticGrantAction
  subject: AuthorizationSubject
  scope: RoleScope
}

export type StaticAuthorizationGrantInput = {
  source: StaticAuthorizationGrantSource
  action: StaticGrantAction
  subject: AuthorizationSubject
  scope: AuthorizationScope
}

const normalizeStaticGrant = (
  grant: StaticAuthorizationGrantInput
): StaticAuthorizationGrant | null => {
  if (grant.subject === 'audit' && !['read', 'view_audit_inputs'].includes(grant.action)) return null
  if (grant.action === 'view_audit_inputs' && grant.subject !== 'audit') return null
  if (grant.source !== 'role') return null
  if (grant.scope.type === 'entity') return null

  if (grant.action === 'manage_assignments' && !canSubjectManageAssignments(grant.subject)) return null
  if ((grant.subject === 'debt_management') !== (grant.action === 'override_payment_debt')) return null
  if (grant.action !== 'manage_assignments' && grant.action !== 'view_audit_inputs'
    && grant.action !== 'override_payment_debt' && !isRoleAbility(grant)) return null
  if (!isAbilityAllowedForRoleScope(grant.subject, grant.scope.type)) return null
  return { ...grant, scope: grant.scope }
}

const buildScopeKey = (scope: RoleScope): string => {
  if (scope.type === 'global') return 'global'
  if (scope.type === 'agency') return `agency:${scope.agencyId}`
  return `program:${scope.agencyId}:${scope.transferPaymentId}`
}

export const buildStaticGrantKey = (grant: StaticAuthorizationGrant): string => {
  return `${grant.source}:${grant.action}:${grant.subject}:${buildScopeKey(grant.scope)}`
}

export const staticGrantAllows = (
  grant: Pick<StaticAuthorizationGrant, 'subject' | 'action' | 'scope'>,
  subject: AuthorizationSubject,
  action: StaticGrantAction,
  scope: AuthorizationScope
): boolean => grantAllows<AuthorizationSubject, StaticGrantAction, AuthorizationScope>(
  { subject: grant.subject, actions: [grant.action], scope: grant.scope },
  { subject, action, scope },
  isAuthorizationScopeCovered
)

/** Canonical evaluator for expanded role grants and independent roster-management grants. */
export class UserAbilities {
  private readonly grants: StaticAuthorizationGrant[]

  constructor(grants: ReadonlyArray<StaticAuthorizationGrantInput>) {
    const normalized = new Map<string, StaticAuthorizationGrant>()
    for (const grant of grants) {
      const candidate = normalizeStaticGrant(grant)
      if (!candidate) continue
      normalized.set(buildStaticGrantKey(candidate), candidate)
    }
    this.grants = [...normalized.values()]
  }

  getGrants(): StaticAuthorizationGrant[] {
    return this.grants
      .map(grant => ({ ...grant, scope: { ...grant.scope } }))
      .sort((left, right) => buildStaticGrantKey(left).localeCompare(buildStaticGrantKey(right)))
  }

  canViewAuditInputs(requiredScope: AuthorizationScope): boolean {
    return this.grants.some(grant => staticGrantAllows(grant, 'audit', 'view_audit_inputs', requiredScope))
  }

  canOverridePaymentDebt(requiredScope: AuthorizationScope): boolean {
    return this.grants.some(grant => staticGrantAllows(grant, 'debt_management', 'override_payment_debt', requiredScope))
  }

  canManageAssignments(subject: AuthorizationSubject, requiredScope: AuthorizationScope): boolean {
    return this.grants.some(grant => staticGrantAllows(grant, subject, 'manage_assignments', requiredScope))
  }

  authorize(
    subject: AuthorizationSubject,
    action: AuthorizationAction,
    requiredScope: AuthorizationScope
  ): boolean {
    return this.grants.some(grant => staticGrantAllows(grant, subject, action, requiredScope))
  }
}

export type ExactAuthorizationGrantSource = 'assignment' | 'approval'

export type ExactEntityTarget<EntityType extends string = string> = {
  entityType: EntityType
  entityId: string
}

export type ExactEntityGrant<EntityType extends string = string> = {
  source: ExactAuthorizationGrantSource
  entityType: EntityType
  entityId: string
  actions: ReadonlySet<AuthorizationAction>
}

export const exactEntityGrantAllows = <EntityType extends string>(
  grant: ExactEntityGrant<EntityType>,
  entityType: EntityType,
  entityId: string,
  action: AuthorizationAction
): boolean => grant.entityType === entityType
  && String(grant.entityId) === String(entityId)
  && grant.actions.has(action)

export const isRoleGrantSubject = (
  subject: AuthorizationSubject
): subject is RoleAbilitySubject => ROLE_PERMISSION_SUBJECTS.includes(subject)
