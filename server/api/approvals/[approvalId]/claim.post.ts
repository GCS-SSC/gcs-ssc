import { defineEventHandler, getRouterParam } from 'h3'
import { notFound, throwApiError } from '~~/server/utils/api-errors'
import { requireAuthContext } from '~~/server/auth/authorize'
import { authorizeApprovalGroupClaim, prepareApprovalGroupClaim } from '~~/server/auth/group-claims'
import { isPositivePostgresBigintText } from '~~/shared/utils/database-id'

export default defineEventHandler(async event => {
  await requireAuthContext(event)
  const id = getRouterParam(event, 'approvalId') ?? ''
  if (!isPositivePostgresBigintText(id)) return await notFound(event, 'APPROVAL_NOT_FOUND', 'apiErrors.admin_common.not_found')
  const target = await prepareApprovalGroupClaim(event, id)
  return await event.context.$db.transaction().execute(async trx => {
    const { actorId, groupId } = await authorizeApprovalGroupClaim(event, trx, id, target)
    const claimed = await trx.updateTable('Common_Approval').set({ egcs_cn_assigneduser: actorId })
      .where('id', '=', id).where('egcs_cn_assigneduser', 'is', null)
      .returning('id').executeTakeFirst()
    if (!claimed) return await throwApiError(event, { statusCode: 409, code: 'GROUP_WORK_ALREADY_CLAIMED', key: 'apiErrors.request.invalid_status' })
    return { id, egcs_cn_assigneduser: actorId, egcs_cn_assignedgroup: groupId }
  })
})
