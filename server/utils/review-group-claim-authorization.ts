import type { H3Event } from 'h3'
import type { Transaction } from 'kysely'
import type { Database } from '~~/shared/types/database'
import { requireFreshAuthContext } from '~~/server/auth/authorize'
import { resolveCurrentCommonUser } from './additional-reviewer-runtime'
import { forbidden, notFound, throwApiError } from './api-errors'
import { resolveAgencyValidEntityAssigneeIdsWithDb } from './entity-assignment'
import { lockActiveGroupMember } from './groups'
import type { ReviewRuntimeEntityContext } from './review-runtime-access'
import { getReviewRuntimeOwnerAgencyId, lockReviewRuntimeTarget, resolveReviewRuntimeEntityFromReview } from './review-runtime-access'
import { assertReviewNotLocked } from './review-runtime-state'

export const authorizeReviewGroupClaim = async (
  event: H3Event,
  trx: Transaction<Database>,
  context: ReviewRuntimeEntityContext,
  id: string
) => {
  await requireFreshAuthContext(event, trx)
  await lockReviewRuntimeTarget(trx, context)
  const fresh = await resolveReviewRuntimeEntityFromReview(trx, id)
  if (!fresh || fresh.entityType !== context.entityType || fresh.entityId !== context.entityId
    || fresh.reviewSetId !== context.reviewSetId) {
    return await throwApiError(event, { statusCode: 409, code: 'REVIEW_OWNER_CHANGED', key: 'apiErrors.request.invalid_status' })
  }
  const review = await trx.selectFrom('Common_Review')
    .innerJoin('Common_Review_Set', 'Common_Review_Set.id', 'Common_Review.egcs_cn_reviewset')
    .innerJoin('Common_Runtime_Item as Review_Item', 'Review_Item.id', 'Common_Review.egcs_cn_runtimeitem')
    .innerJoin('Common_Runtime_Item as Set_Item', 'Set_Item.id', 'Common_Review_Set.egcs_cn_runtimeitem')
    .select(['Common_Review.egcs_cn_group', 'Common_Review.egcs_cn_groupclaimedby',
      'Review_Item.egcs_cn_state as reviewState', 'Set_Item.egcs_cn_state as setState'])
    .where('Common_Review.id', '=', id).where('Common_Review._deleted', '=', false).executeTakeFirst()
  if (!review) return await notFound(event, 'REVIEW_NOT_FOUND', 'apiErrors.admin_common.not_found')
  await assertReviewNotLocked(event, review.reviewState, review.setState)
  if (!review.egcs_cn_group || review.egcs_cn_groupclaimedby) {
    return await throwApiError(event, { statusCode: 409, code: 'GROUP_WORK_ALREADY_CLAIMED', key: 'apiErrors.request.invalid_status' })
  }
  const actor = await resolveCurrentCommonUser(event, trx)
  if (!actor || !await lockActiveGroupMember(trx, String(review.egcs_cn_group), actor.id)) return await forbidden(event)
  const groupId = String(review.egcs_cn_group)
  const agencyId = getReviewRuntimeOwnerAgencyId(fresh)
  const group = await trx.selectFrom('Common_Group').select('egcs_cn_agency')
    .where('id', '=', groupId).where('_deleted', '=', false).executeTakeFirst()
  if (!agencyId || !group || String(group.egcs_cn_agency) !== agencyId) return await forbidden(event)
  const eligible = await resolveAgencyValidEntityAssigneeIdsWithDb(trx, 'commonreview', id, [actor.id])
  if (!eligible.has(actor.id)) return await forbidden(event)
  return { actorId: actor.id, groupId }
}
