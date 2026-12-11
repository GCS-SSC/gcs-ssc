import type { Kysely } from 'kysely'
import type { AssignableEntityType, Database } from '~~/shared/types/database'
import type { Scope } from '~~/shared/utils/scopes'
import type { AbilityAction } from '~~/shared/utils/abilities'
import { isRuntimeAssignableEntityType } from '~~/shared/utils/entity-assignments'
import type { AuthContext } from '~~/server/auth/authorize'
import { resolveAgreementScopeContext } from './agreement'

export const resolveCreditMemoAuthorityTarget = async (db: Kysely<Database>, entityType: AssignableEntityType, entityId: string) => {
  const visited = new Set<string>()
  let current = { entityType, entityId }
  while (isRuntimeAssignableEntityType(current.entityType)) {
    const { resolveEntityAssignmentSourceTarget } = await import('./entity-assignment')
    const key = `${current.entityType}:${current.entityId}`
    if (visited.has(key)) return null
    visited.add(key)
    const source = await resolveEntityAssignmentSourceTarget(db, current.entityType, current.entityId)
    if (!source) return null
    current = source
  }
  return current.entityType === 'fundingcaseaccountreceivablecreditmemo' ? current.entityId : null
}

export const canAccessCreditMemoTargetScopes = async (
  db: Kysely<Database>, auth: AuthContext, entityType: AssignableEntityType, entityId: string,
  action: AbilityAction | 'manage_assignments',
  allowsScope: (scope: Scope) => boolean | Promise<boolean> = scope => action === 'manage_assignments'
    ? auth.userAbilities.canManageAssignments('account_receivable', scope)
    : auth.userAbilities.authorize('account_receivable', action, scope)
) => {
  const id = await resolveCreditMemoAuthorityTarget(db, entityType, entityId)
  if (!id) return true
  const { resolveAccountReceivableCreditMemoRuntimeContext } = await import('./account-receivable-context')
  const context = await resolveAccountReceivableCreditMemoRuntimeContext(db, id)
  if (!context) return false
  if (!await allowsScope(context.scope)) return false
  for (const agreementId of context.agreementIds) {
    const owner = await resolveAgreementScopeContext(agreementId, db)
    if (!owner || owner.agencyId !== context.agencyId) return false
    if (!await allowsScope(owner.scope)) return false
  }
  return true
}
