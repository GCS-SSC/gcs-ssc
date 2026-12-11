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

export { isAuthorizationScopeCovered as isScopeCovered }
