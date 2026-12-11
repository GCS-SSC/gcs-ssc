import { defineEventHandler, getRouterParam } from 'h3'
import { isActiveGroupMember } from '~~/server/utils/groups'
import { notFound } from '~~/server/utils/api-errors'
import {
  resolveAgencyValidEntityAssigneeIdsWithDb,
  canManageEntityAssignments
} from '~~/server/utils/entity-assignment'
import { getReviewRuntimeOwnerAgencyId, isReviewRuntimeEntityWorkable } from '~~/server/utils/review-runtime-access'
import { authorizeRecommendationRead } from '~~/server/utils/recommendation-read-authorization'
import { isPositivePostgresBigintText } from '~~/shared/utils/database-id'

export default defineEventHandler(async event => {
  const recommendationId = getRouterParam(event, 'recommendationId')
  if (!recommendationId) {
    return await notFound(event, 'RECOMMENDATION_NOT_FOUND', 'apiErrors.admin_common.not_found')
  }
  if (!isPositivePostgresBigintText(recommendationId)) {
    return await notFound(event, 'RECOMMENDATION_NOT_FOUND', 'apiErrors.admin_common.not_found')
  }
  const { actor, row, runtimeContext, grant, hasUpdateRole, approvalSubmission } = await authorizeRecommendationRead(event, recommendationId)
  const approvalRuntime = row.runtimeState === 'awaiting_action'
    || row.runtimeState === 'approved'
    || row.runtimeState === 'denied'
    ? await event.context.$db.selectFrom('Common_Routing_Slip')
        .innerJoin('Common_Runtime_Item as Routing_Item', 'Routing_Item.id', 'Common_Routing_Slip.egcs_cn_runtimeitem')
        .select([
          'Common_Routing_Slip.id as routingSlipId',
          'Routing_Item.egcs_cn_runtime as approvalRuntimeId',
          'Routing_Item.egcs_cn_state as approvalRuntimeState'
        ])
        .where('Common_Routing_Slip.egcs_cn_entitytype', '=', 'commonrecommendation')
        .where('Common_Routing_Slip.egcs_cn_entityid', '=', recommendationId)
        .where('Routing_Item.egcs_cn_parentruntimeitem', '=', row.runtimeItemId)
        .where('Common_Routing_Slip._deleted', '=', false)
        .where('Routing_Item._deleted', '=', false)
        .orderBy('Common_Routing_Slip.id', 'desc')
        .executeTakeFirst()
    : null
  const { publicationDefinition: _publicationDefinition, ...recommendation } = row
  const isWorkable = runtimeContext
    ? await isReviewRuntimeEntityWorkable(event.context.$db, runtimeContext)
    : false
  const claimGroup = row.egcs_cn_group
    ? await event.context.$db.selectFrom('Common_Group').select('egcs_cn_agency').where('id', '=', String(row.egcs_cn_group)).where('_deleted', '=', false).executeTakeFirst()
    : null
  const groupMatchesOwner = runtimeContext && claimGroup
    && String(claimGroup.egcs_cn_agency) === getReviewRuntimeOwnerAgencyId(runtimeContext)
  return {
    ...recommendation,
    ...approvalSubmission,
    approvalRuntimeId: approvalRuntime ? String(approvalRuntime.approvalRuntimeId) : null,
    approvalRuntimeState: approvalRuntime?.approvalRuntimeState ?? null,
    routingSlipId: approvalRuntime ? String(approvalRuntime.routingSlipId) : null,
    can_read: true,
    can_claim: row.runtimeState === 'active' && isWorkable && Boolean(groupMatchesOwner) && Boolean(row.egcs_cn_group)
      && !row.egcs_cn_groupclaimedby && Boolean(actor.commonUserId)
      && await isActiveGroupMember(event.context.$db, String(row.egcs_cn_group), actor.commonUserId!)
      && (await resolveAgencyValidEntityAssigneeIdsWithDb(event.context.$db, 'commonrecommendation', recommendationId, [actor.commonUserId!])).has(actor.commonUserId!),
    can_update_role: hasUpdateRole,
    can_update: row.runtimeState === 'active' && isWorkable
      && grant?.actions.has('update') === true && hasUpdateRole,
    can_manage_assignments: await canManageEntityAssignments(event, 'commonrecommendation', recommendationId),
    is_assigned: grant !== null,
    is_primary: grant?.isPrimary === true
  }
})
