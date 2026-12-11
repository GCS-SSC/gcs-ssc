export const AUTHORIZATION_ACTIONS = ['create', 'read', 'update', 'delete'] as const

export type AuthorizationAction = (typeof AUTHORIZATION_ACTIONS)[number]

export const MANAGE_ASSIGNMENTS_ACTION = 'manage_assignments' as const
export const STATIC_GRANT_ACTIONS = [...AUTHORIZATION_ACTIONS, MANAGE_ASSIGNMENTS_ACTION, 'view_audit_inputs', 'override_payment_debt'] as const
export type StaticGrantAction = (typeof STATIC_GRANT_ACTIONS)[number]

export const isAuthorizationAction = (value: unknown): value is AuthorizationAction => {
  return typeof value === 'string'
    && AUTHORIZATION_ACTIONS.includes(value as AuthorizationAction)
}
