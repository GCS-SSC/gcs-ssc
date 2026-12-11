import type { AuthorizationScope, RoleScope } from 'gcs-common-authorization'
import type { AuthorizationAction } from '~~/shared/auth/actions'
import { isRoleAbility, ROLE_PERMISSION_SUBJECTS, type AuthorizationSubject, type RoleAbilitySubject } from '~~/shared/auth/abilities'
import { canSubjectManageAssignments, isAbilityAllowedForRoleScope } from '~~/shared/auth/role-scopes'
import { staticGrantAllows, type StaticAuthorizationGrant, type StaticAuthorizationGrantInput } from '~~/shared/auth/grants'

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

export const isRoleGrantSubject = (
  subject: AuthorizationSubject
): subject is RoleAbilitySubject => ROLE_PERMISSION_SUBJECTS.includes(subject)
