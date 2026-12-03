import {
  isAuthorizationScopeCovered,
  type AgencyScope,
  type AuthorizationScope,
  type EntityScope,
  type GlobalScope,
  type ProgramScope,
  type RoleScope
} from '@gcs-ssc/authorization'

export type { AgencyScope, EntityScope, GlobalScope, ProgramScope, RoleScope }
export type Scope = AuthorizationScope

export const isScopeCovered = (
  grantScope: Scope,
  requiredScope: Scope
): boolean => isAuthorizationScopeCovered(grantScope, requiredScope)
