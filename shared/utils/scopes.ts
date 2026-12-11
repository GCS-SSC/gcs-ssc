import {
  isAuthorizationScopeCovered,
  type AgencyScope,
  type AuthorizationScope,
  type EntityScope,
  type GlobalScope,
  type ProgramScope,
  type RoleScope
} from 'gcs-common-authorization'

export type { AgencyScope, EntityScope, GlobalScope, ProgramScope, RoleScope }
export type Scope = AuthorizationScope

export { isAuthorizationScopeCovered as isScopeCovered }
