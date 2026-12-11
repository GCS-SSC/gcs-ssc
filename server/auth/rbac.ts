import { isRoleAbilitySubject } from '~~/shared/auth/abilities'
import { UserAbilities } from './role-grants'
import {
  resolveAssignedItemGrant,
  resolveAssignedItemTargetGrant,
  StaticAuthorizationRepository
} from './index'
import type { Kysely } from 'kysely'
import type { Database } from '~~/shared/types/database'
import { getActiveStructuralRoleAssignments } from '~~/server/utils/active-user-scopes'

export const defineUserAbilities = async (
  userId: string,
  db: Kysely<Database>
): Promise<UserAbilities> => {
  const repository = new StaticAuthorizationRepository(db, getActiveStructuralRoleAssignments)
  return await repository.loadUserAbilities(userId)
}

export const defineUsersAbilities = async (
  userIds: string[],
  db: Kysely<Database>
): Promise<Map<string, UserAbilities>> => {
  const repository = new StaticAuthorizationRepository(db, getActiveStructuralRoleAssignments)
  return await repository.loadUsersAbilities(userIds)
}

export const getUserAssignmentAgencyScopes = async (
  userId: string,
  db: Kysely<Database>
): Promise<Array<{ agencyId: string }>> => {
  const repository = new StaticAuthorizationRepository(db, getActiveStructuralRoleAssignments)
  const agencyIds = await repository.listAssignedAgencyIds(userId)
  return agencyIds.map(agencyId => ({ agencyId }))
}

export {
  isRoleAbilitySubject,
  resolveAssignedItemGrant,
  resolveAssignedItemTargetGrant,
  UserAbilities
}
