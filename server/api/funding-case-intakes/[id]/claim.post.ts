import { defineEventHandler, getRouterParam } from 'h3'
import { notFound } from '~~/server/utils/api-errors'
import { requireAuthContext } from '~~/server/auth/authorize'
import { authorizeFundingIntakeGroupClaim } from '~~/server/auth/group-claims'
import { isPositivePostgresBigintText } from '~~/shared/utils/database-id'

export default defineEventHandler(async event => {
  await requireAuthContext(event)
  const id = getRouterParam(event, 'id') ?? ''
  if (!isPositivePostgresBigintText(id)) return await notFound(event, 'FUNDING_CASE_INTAKE_NOT_FOUND', 'apiErrors.admin_common.not_found')
  return await event.context.$db.transaction().execute(async trx => {
    const { actorId, groupId } = await authorizeFundingIntakeGroupClaim(event, trx, id)
    const assignments = await trx.selectFrom('Common_Entity_Assignment')
      .select(['id', 'egcs_cn_user']).where('egcs_cn_entitytype', '=', 'fundingcaseintake')
      .where('egcs_cn_entityid', '=', id).where('_deleted', '=', false).orderBy('id').forUpdate().execute()
    if (!assignments.some(item => String(item.egcs_cn_user) === actorId)) {
      await trx.insertInto('Common_Entity_Assignment').values({
        egcs_cn_entitytype: 'fundingcaseintake', egcs_cn_entityid: id,
        egcs_cn_user: actorId, egcs_cn_isprimary: assignments.length === 0,
        egcs_cn_createdby: actorId
      }).execute()
    }
    await trx.updateTable('Funding_Case_Intake_Profile').set({ egcs_fi_groupclaimedby: actorId })
      .where('id', '=', id).execute()
    return { id, egcs_fi_group: groupId, egcs_fi_groupclaimedby: actorId }
  })
})
