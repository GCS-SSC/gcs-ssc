import type { Kysely, Transaction } from 'kysely'
import type { Database } from '~~/shared/types/database'
import type { AuthorizationScope } from 'gcs-common-authorization'
import { defineUsersAbilities } from '~~/server/auth/rbac'
import { lockAssignableGroup } from './groups'

const activeUsers = (db: Kysely<Database>) => db.selectFrom('Common_User')
  .innerJoin('user', 'user.id', 'Common_User.egcs_cn_authuserid')
  .select(['Common_User.id as id', 'Common_User.egcs_cn_name as name', 'user.id as authId'])
  .where('Common_User._deleted', '=', false).where('user._deleted', '=', false)

export const lockIntakeAssignee = async (trx: Transaction<Database>, userId: string, scope: AuthorizationScope) => {
  const user = await activeUsers(trx).where('Common_User.id', '=', userId).forShare(['Common_User', 'user']).executeTakeFirst()
  if (!user) return false
  const abilities = await defineUsersAbilities([user.authId], trx)
  return abilities.get(user.authId)?.authorize('funding_case', 'update', scope) === true
}

export const listIntakeAssignmentOptions = async (db: Kysely<Database>, agencyId: string, scope: AuthorizationScope) => {
  const [groups, users] = await Promise.all([
    db.selectFrom('Common_Group').select(['id', 'egcs_cn_name_en as name_en', 'egcs_cn_name_fr as name_fr'])
      .where('egcs_cn_agency', '=', agencyId).where('_deleted', '=', false)
      .where(eb => eb.exists(eb.selectFrom('Common_Group_Member as member')
        .innerJoin('Common_User as member_user', 'member_user.id', 'member.egcs_cn_user')
        .innerJoin('user as account', 'account.id', 'member_user.egcs_cn_authuserid')
        .select('member.id').whereRef('member.egcs_cn_group', '=', 'Common_Group.id')
        .where('member._deleted', '=', false).where('member_user._deleted', '=', false).where('account._deleted', '=', false)))
      .orderBy('egcs_cn_name_en').execute(),
    activeUsers(db).orderBy('Common_User.egcs_cn_name').execute()
  ])
  const abilities = await defineUsersAbilities(users.map(user => user.authId), db)
  return {
    groups,
    users: users.filter(user => abilities.get(user.authId)?.authorize('funding_case', 'update', scope))
      .map(({ id, name }) => ({ id, name }))
  }
}

export const validateIntakeAssignment = async (
  trx: Transaction<Database>, agencyId: string, scope: AuthorizationScope,
  groupId: string | null, userId: string | null
) => {
  if (groupId && userId) return false
  if (groupId) return lockAssignableGroup(trx, groupId, agencyId)
  if (userId) return lockIntakeAssignee(trx, userId, scope)
  return true
}
