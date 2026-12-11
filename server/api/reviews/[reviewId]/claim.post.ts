import { authorizeReviewGroupClaim } from '~~/server/utils/review-group-claim-authorization'
import { defineEventHandler, getRouterParam } from 'h3'
import { notFound } from '~~/server/utils/api-errors'
import { requireAuthContext } from '~~/server/auth/authorize'
import { resolveReviewRuntimeEntityFromReview } from '~~/server/utils/review-runtime-access'
import { isPositivePostgresBigintText } from '~~/shared/utils/database-id'

export default defineEventHandler(async event => {
  await requireAuthContext(event)
  const id = getRouterParam(event, 'reviewId') ?? ''
  if (!isPositivePostgresBigintText(id)) return await notFound(event, 'REVIEW_NOT_FOUND', 'apiErrors.admin_common.not_found')
  const context = await resolveReviewRuntimeEntityFromReview(event.context.$db, id)
  if (!context) return await notFound(event, 'REVIEW_NOT_FOUND', 'apiErrors.admin_common.not_found')
  return await event.context.$db.transaction().execute(async trx => {
    const { actorId, groupId } = await authorizeReviewGroupClaim(event, trx, context, id)
    const assignments = await trx.selectFrom('Common_Entity_Assignment')
      .select(['id', 'egcs_cn_user']).where('egcs_cn_entitytype', '=', 'commonreview')
      .where('egcs_cn_entityid', '=', id).where('_deleted', '=', false).orderBy('id').forUpdate().execute()
    if (!assignments.some(item => String(item.egcs_cn_user) === actorId)) {
      await trx.insertInto('Common_Entity_Assignment').values({
        egcs_cn_entitytype: 'commonreview', egcs_cn_entityid: id,
        egcs_cn_user: actorId, egcs_cn_isprimary: assignments.length === 0,
        egcs_cn_createdby: actorId
      }).execute()
    }
    await trx.updateTable('Common_Review').set({ egcs_cn_groupclaimedby: actorId }).where('id', '=', id).execute()
    return { id, egcs_cn_group: groupId, egcs_cn_groupclaimedby: actorId }
  })
})
