import type { AuthorizationAction } from './actions.ts'
import { isAuthorizationAction } from './actions.ts'

export const ROLE_PERMISSION_SUBJECTS = [
  'audit',
  'help',
  'system',
  'agency',
  'transfer_payment',
  'role',
  'user',
  'group',
  'agreement',
  'applicant_recipient',
  'funding_case',
  'journal_voucher',
  'correction',
  'account_receivable',
  'debt_management'
] as const

export const AUTHORIZATION_SUBJECTS = ROLE_PERMISSION_SUBJECTS

export const ROLE_ABILITY_SUBJECTS = ROLE_PERMISSION_SUBJECTS

export type RolePermissionSubject = (typeof ROLE_PERMISSION_SUBJECTS)[number]
export type RoleAbilitySubject = RolePermissionSubject
export type AuthorizationSubject = (typeof AUTHORIZATION_SUBJECTS)[number]

export type RoleAbility = {
  action: AuthorizationAction
  subject: RoleAbilitySubject
}

export const isRoleAbility = (
  value: { action: unknown; subject: unknown }
): value is RoleAbility => {
  return isAuthorizationAction(value.action)
    && typeof value.subject === 'string'
    && ROLE_PERMISSION_SUBJECTS.includes(value.subject as RolePermissionSubject)
}

export const isAuthorizationSubject = (value: unknown): value is AuthorizationSubject => {
  return typeof value === 'string'
    && AUTHORIZATION_SUBJECTS.includes(value as AuthorizationSubject)
}

export const isRoleAbilitySubject = (
  subject: string
): subject is RoleAbilitySubject => ROLE_ABILITY_SUBJECTS.includes(subject as RoleAbilitySubject)
