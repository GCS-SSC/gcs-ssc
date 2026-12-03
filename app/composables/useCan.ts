import type { AbilityAction, AuthorizationSubject } from '~~/shared/utils/abilities'
import type { RoleScopeType } from '~~/shared/utils/role-scope'
import type { Scope } from '~~/shared/utils/scopes'

export const useCan = () => {
  const { authorize, hasAbility, canManageAssignments, permissionsReady } = useAuth()

  const can = <A extends AbilityAction>(
    subject: AuthorizationSubject,
    action: A,
    scope: Scope
  ) => authorize(subject, action, scope)

  const canAny = <A extends AbilityAction>(
    subject: AuthorizationSubject,
    action: A,
    roleScopeTypes?: readonly RoleScopeType[]
  ) => roleScopeTypes === undefined
    ? hasAbility(subject, action)
    : hasAbility(subject, action, roleScopeTypes)

  return {
    can,
    canAny,
    permissionsReady,
    canManageAssignments
  }
}
