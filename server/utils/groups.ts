import type { H3Event } from 'h3'
import type { Kysely, Transaction } from 'kysely'
import type { Database } from '~~/shared/types/database'
import { authorize, authorizeWithFreshAuthContext, requireFreshAuthContext } from '~~/server/auth/authorize'
import { notFound } from './api-errors'
import { isPositivePostgresBigintText } from '~~/shared/utils/database-id'

import { authorizeApprovalTemplateById, resolveApprovalTemplateScopeContextFromTemplateId } from './approval-template-scope'
import { authorizeAgencyWorkflowSetup } from './agency-workflow-authorization'

type Db = Kysely<Database> | Transaction<Database>

export const requireGroup = async (event: H3Event, db: Db, id: string) => {
  if (!isPositivePostgresBigintText(id)) return await notFound(event, 'GROUP_NOT_FOUND', 'apiErrors.admin_common.not_found')
  const group = await db.selectFrom('Common_Group')
    .innerJoin('Agency_Profile', 'Agency_Profile.id', 'Common_Group.egcs_cn_agency')
    .selectAll('Common_Group').where('Common_Group.id', '=', id)
    .where('Common_Group._deleted', '=', false).where('Agency_Profile._deleted', '=', false).executeTakeFirst()
  if (!group) return await notFound(event, 'GROUP_NOT_FOUND', 'apiErrors.admin_common.not_found')
  return group
}

export const authorizeGroup = async (
  event: H3Event,
  db: Db,
  id: string,
  action: 'read' | 'update' | 'delete'
) => {
  const group = await requireGroup(event, db, id)
  await authorize(event, 'group', action, { type: 'agency', agencyId: String(group.egcs_cn_agency) })
  return group
}

export const authorizeGroupLookup = async (
  event: H3Event,
  { approvalTemplateId, workflowSetupId, requestedAgencyId }: {
    approvalTemplateId?: string
    workflowSetupId?: string
    requestedAgencyId?: string
  }
) => {
  let agencyId = requestedAgencyId
  if (approvalTemplateId) {
    const scope = await resolveApprovalTemplateScopeContextFromTemplateId(event.context.$db, approvalTemplateId)
    if (!scope) return await notFound(event, 'APPROVAL_TEMPLATE_NOT_FOUND', 'apiErrors.admin_common.not_found')
    const authorized = await authorizeApprovalTemplateById(event, 'update', scope.agencyId, approvalTemplateId)
    agencyId = authorized.agencyId
  } else if (workflowSetupId) {
    const setup = await event.context.$db.selectFrom('Common_Workflow_Setup')
      .innerJoin('Agency_Profile', 'Agency_Profile.id', 'Common_Workflow_Setup.egcs_cn_agency')
      .select('Common_Workflow_Setup.egcs_cn_agency as agencyId')
      .where('Common_Workflow_Setup.id', '=', workflowSetupId)
      .where('Common_Workflow_Setup._deleted', '=', false).where('Agency_Profile._deleted', '=', false)
      .executeTakeFirst()
    if (!setup) return await notFound(event, 'WORKFLOW_SETUP_NOT_FOUND', 'apiErrors.admin_common.not_found')
    agencyId = await authorizeAgencyWorkflowSetup(event, 'update', String(setup.agencyId), workflowSetupId)
  }
  if (!agencyId) return await notFound(event, 'AGENCY_NOT_FOUND', 'apiErrors.admin_common.not_found')
  if (!approvalTemplateId && !workflowSetupId) await authorize(event, 'group', 'read', { type: 'agency', agencyId })
  return agencyId
}

export const authorizeFreshGroup = async (
  event: H3Event,
  trx: Transaction<Database>,
  id: string,
  action: 'update' | 'delete'
) => {
  const authContext = await requireFreshAuthContext(event, trx)
  const observed = await requireGroup(event, trx, id)
  const agencyId = String(observed.egcs_cn_agency)
  const agency = await trx.selectFrom('Agency_Profile').select('id')
    .where('id', '=', agencyId).where('_deleted', '=', false).forShare().executeTakeFirst()
  if (!agency) return await notFound(event, 'GROUP_NOT_FOUND', 'apiErrors.admin_common.not_found')
  const group = await trx.selectFrom('Common_Group').selectAll()
    .where('id', '=', id).where('egcs_cn_agency', '=', agencyId)
    .where('_deleted', '=', false).forUpdate().executeTakeFirst()
  if (!group) return await notFound(event, 'GROUP_NOT_FOUND', 'apiErrors.admin_common.not_found')
  await authorizeWithFreshAuthContext(event, authContext, 'group', action, { type: 'agency', agencyId })
  return group
}

export const isActiveGroupMember = async (db: Db, groupId: string, commonUserId: string) => Boolean(await db
  .selectFrom('Common_Group_Member')
  .innerJoin('Common_Group', 'Common_Group.id', 'Common_Group_Member.egcs_cn_group')
  .innerJoin('Common_User', 'Common_User.id', 'Common_Group_Member.egcs_cn_user')
  .innerJoin('user', 'user.id', 'Common_User.egcs_cn_authuserid')
  .select('Common_Group_Member.id')
  .where('Common_Group_Member.egcs_cn_group', '=', groupId)
  .where('Common_Group_Member.egcs_cn_user', '=', commonUserId)
  .where('Common_Group_Member._deleted', '=', false)
  .where('Common_Group._deleted', '=', false)
  .where('Common_User._deleted', '=', false)
  .where('user._deleted', '=', false)
  .executeTakeFirst())

export const lockActiveGroupMember = async (trx: Transaction<Database>, groupId: string, commonUserId: string) => Boolean(await trx
  .selectFrom('Common_Group_Member')
  .innerJoin('Common_Group', 'Common_Group.id', 'Common_Group_Member.egcs_cn_group')
  .innerJoin('Common_User', 'Common_User.id', 'Common_Group_Member.egcs_cn_user')
  .innerJoin('user', 'user.id', 'Common_User.egcs_cn_authuserid')
  .select('Common_Group_Member.id')
  .where('Common_Group_Member.egcs_cn_group', '=', groupId)
  .where('Common_Group_Member.egcs_cn_user', '=', commonUserId)
  .where('Common_Group_Member._deleted', '=', false)
  .where('Common_Group._deleted', '=', false)
  .where('Common_User._deleted', '=', false)
  .where('user._deleted', '=', false)
  .forUpdate(['Common_Group_Member', 'Common_Group'])
  .executeTakeFirst())

export const lockAssignableGroup = async (trx: Transaction<Database>, groupId: string, agencyId: string) => {
  if (!isPositivePostgresBigintText(groupId)) return false
  const group = await trx.selectFrom('Common_Group').select('id')
    .where('id', '=', groupId).where('egcs_cn_agency', '=', agencyId)
    .where('_deleted', '=', false).forUpdate().executeTakeFirst()
  if (!group) return false
  return Boolean(await trx.selectFrom('Common_Group_Member')
    .innerJoin('Common_User', 'Common_User.id', 'Common_Group_Member.egcs_cn_user')
    .innerJoin('user', 'user.id', 'Common_User.egcs_cn_authuserid')
    .select('Common_Group_Member.id')
    .where('Common_Group_Member.egcs_cn_group', '=', groupId)
    .where('Common_Group_Member._deleted', '=', false)
    .where('Common_User._deleted', '=', false)
    .where('user._deleted', '=', false)
    .forUpdate('Common_Group_Member').executeTakeFirst())
}

export const listAgencyGroupUsers = async (db: Db, agencyId: string): Promise<Array<{ id: string; name: string }>> => {
  const users = await db.selectFrom('Common_User')
    .innerJoin('user', 'user.id', 'Common_User.egcs_cn_authuserid')
    .innerJoin('user_role_assignment', 'user_role_assignment.user_id', 'user.id')
    .innerJoin('role', 'role.id', 'user_role_assignment.role_id')
    .select(['Common_User.id as id', 'Common_User.egcs_cn_name as name'])
    .where('Common_User._deleted', '=', false)
    .where('user._deleted', '=', false)
    .where('user_role_assignment._deleted', '=', false)
    .where('role._deleted', '=', false)
    .where('role.agency_id', '=', agencyId)
    .distinct()
    .orderBy('Common_User.egcs_cn_name')
    .execute()
  return users.map(user => ({ id: String(user.id), name: user.name }))
}
