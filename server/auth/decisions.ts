import type { AuthorizationAction } from '~~/shared/auth/actions'
import type { AuthorizationSubject } from '~~/shared/auth/abilities'
import type { UserAbilities } from './role-grants'
import type { AuthorizationScope } from 'gcs-common-authorization'

export type AuthorizationResolution<T = undefined> =
  | { denied: true; data?: T }
  | { bypass: true; data?: T }
  | { scope: AuthorizationScope; data?: T }
  | { scopes: AuthorizationScope[]; data?: T }
  | { agencyIds: string[]; hasGlobalAccess?: boolean }

export type AuthorizationDecision<T = undefined> =
  | { allowed: false }
  | {
    allowed: true
    data?: T
    scope?: AuthorizationScope
    agencyIds?: string[]
    hasGlobalAccess?: boolean
  }

export type ExactRuntimeReadEvidence = {
  hasInheritedOwnerRead: boolean
  hasApprovalAssignment: boolean
}

export const canReadExactRuntimeItem = (
  evidence: ExactRuntimeReadEvidence
): boolean => evidence.hasInheritedOwnerRead
  || evidence.hasApprovalAssignment

export const evaluateAuthorizationResolution = <T>(
  abilities: UserAbilities,
  subject: AuthorizationSubject,
  action: AuthorizationAction,
  resolution: AuthorizationResolution<T>
): AuthorizationDecision<T> => {
  if ('denied' in resolution) return { allowed: false }

  if ('agencyIds' in resolution) {
    if (resolution.agencyIds.length === 0 && !resolution.hasGlobalAccess) {
      return { allowed: false }
    }
    return {
      allowed: true,
      agencyIds: resolution.agencyIds,
      hasGlobalAccess: resolution.hasGlobalAccess
    }
  }

  if ('bypass' in resolution) {
    if (!resolution.bypass) return { allowed: false }
    return { allowed: true, data: resolution.data }
  }

  if ('scopes' in resolution) {
    if (resolution.scopes.length === 0) return { allowed: false }
    const allowed = resolution.scopes.some(scope => abilities.authorize(subject, action, scope))
    if (!allowed) return { allowed: false }
    return { allowed: true, data: resolution.data }
  }

  if (!abilities.authorize(subject, action, resolution.scope)) {
    return { allowed: false }
  }
  return { allowed: true, data: resolution.data, scope: resolution.scope }
}
