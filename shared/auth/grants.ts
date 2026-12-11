import { grantAllows, isAuthorizationScopeCovered, type AuthorizationScope, type RoleScope } from 'gcs-common-authorization'
import type { StaticGrantAction } from './actions'
import type { AuthorizationSubject } from './abilities'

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
