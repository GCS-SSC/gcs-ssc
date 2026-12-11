import type { ExactGrantResolutionOptions } from './exact-authorization'
import type { Kysely } from 'kysely'
import type {
  Database,
  Entity_Type
} from '~~/shared/types/database'
import { AUTHORIZATION_ACTIONS } from '~~/shared/auth/actions'
import type {
  ExactEntityGrant,
  ExactEntityTarget
} from './exact-grants'

export type AssignedItemGrant = ExactEntityGrant<Entity_Type> & {
  commonUserId: string
  assignmentId: string
  isPrimary: boolean
}

export class AssignedItemAuthorizationRepository {
  constructor(private readonly db: Kysely<Database>) {}

  assertFreshContext(): void {
    if (!this.db.isTransaction) {
      throw new Error('Fresh assignment authorization requires an active transaction')
    }
  }

  async resolve(
    applicationUserId: string,
    entityType: Entity_Type,
    entityId: string,
    options: ExactGrantResolutionOptions = {}
  ): Promise<AssignedItemGrant | null> {
    if (options.lock) this.assertFreshContext()

    let query = this.db.selectFrom('user')
      .innerJoin('Common_User', 'Common_User.egcs_cn_authuserid', 'user.id')
      .innerJoin('Common_Entity_Assignment', 'Common_Entity_Assignment.egcs_cn_user', 'Common_User.id')
      .innerJoin('Common_Entity', join => join
        .onRef('Common_Entity.id', '=', 'Common_Entity_Assignment.egcs_cn_entityid')
        .onRef('Common_Entity.egcs_cn_entitytype', '=', 'Common_Entity_Assignment.egcs_cn_entitytype'))
      .select([
        'Common_User.id as common_user_id',
        'Common_Entity_Assignment.id as assignment_id',
        'Common_Entity_Assignment.egcs_cn_isprimary as is_primary'
      ])
      .where('user.id', '=', applicationUserId)
      .where('user._deleted', '=', false)
      .where('Common_User._deleted', '=', false)
      .where('Common_Entity._deleted', '=', false)
      .where('Common_Entity_Assignment.egcs_cn_entitytype', '=', entityType)
      .where('Common_Entity_Assignment.egcs_cn_entityid', '=', entityId)
      .where('Common_Entity_Assignment._deleted', '=', false)

    if (options.lock) query = query.forUpdate('Common_Entity_Assignment')
    const row = await query.executeTakeFirst()
    if (!row) return null

    return {
      source: 'assignment',
      entityType,
      entityId,
      actions: new Set(AUTHORIZATION_ACTIONS),
      commonUserId: String(row.common_user_id),
      assignmentId: String(row.assignment_id),
      isPrimary: row.is_primary
    }
  }

  async resolveTarget(
    applicationUserId: string,
    target: ExactEntityTarget<Entity_Type>,
    options: ExactGrantResolutionOptions = {}
  ): Promise<AssignedItemGrant | null> {
    return await this.resolve(applicationUserId, target.entityType, target.entityId, options)
  }
}

export const resolveAssignedItemGrant = async (
  applicationUserId: string,
  entityType: Entity_Type,
  entityId: string,
  db: Kysely<Database>,
  options: ExactGrantResolutionOptions = {}
): Promise<AssignedItemGrant | null> => {
  const repository = new AssignedItemAuthorizationRepository(db)
  return await repository.resolve(applicationUserId, entityType, entityId, options)
}

export const resolveAssignedItemTargetGrant = async (
  applicationUserId: string,
  target: ExactEntityTarget<Entity_Type>,
  db: Kysely<Database>,
  options: ExactGrantResolutionOptions = {}
): Promise<AssignedItemGrant | null> => {
  const repository = new AssignedItemAuthorizationRepository(db)
  return await repository.resolveTarget(applicationUserId, target, options)
}

export const assignedEntityIdsQuery = (
  db: Kysely<Database>,
  applicationUserId: string,
  entityType: Entity_Type
) => db.selectFrom('Common_Entity_Assignment')
  .innerJoin('Common_User', 'Common_User.id', 'Common_Entity_Assignment.egcs_cn_user')
  .innerJoin('user', 'user.id', 'Common_User.egcs_cn_authuserid')
  .innerJoin('Common_Entity', join => join
    .onRef('Common_Entity.id', '=', 'Common_Entity_Assignment.egcs_cn_entityid')
    .onRef('Common_Entity.egcs_cn_entitytype', '=', 'Common_Entity_Assignment.egcs_cn_entitytype'))
  .where('user.id', '=', applicationUserId)
  .where('user._deleted', '=', false)
  .where('Common_User._deleted', '=', false)
  .where('Common_Entity._deleted', '=', false)
  .where('Common_Entity_Assignment._deleted', '=', false)
  .where('Common_Entity_Assignment.egcs_cn_entitytype', '=', entityType)
  .select('Common_Entity_Assignment.egcs_cn_entityid')
