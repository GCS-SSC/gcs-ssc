import type { H3Event } from 'h3'
import type { Database } from '~~/shared/types/database'
import { resolveAssignedItemGrant } from '~~/server/auth/rbac'
import { resolveAssignmentActor, resolveEntityAssignmentOwner, canAccessEntityAssignmentOwner } from './entity-assignment'
import { fetchRuntimeRecommendation } from './recommendation-runtime'
import { notFound } from './api-errors'
import { resolveAgreementScopeContext, canAccessAgreement } from './agreement'
import { authorizeReviewRuntimeAction, resolveReviewRuntimeEntityFromRecommendation } from './review-runtime-access'
import { resolveCompletionRuntimeEntityFromEntity } from './completion-runtime'

export const authorizeRecommendationRead = async (event: H3Event, recommendationId: string) => {
  const actor = await resolveAssignmentActor(event)
  const row = await fetchRuntimeRecommendation(event.context.$db, recommendationId)
  if (!row) return await notFound(event, 'RECOMMENDATION_NOT_FOUND', 'apiErrors.admin_common.not_found')
  const runtimeContext = await resolveReviewRuntimeEntityFromRecommendation(event.context.$db, recommendationId)
  if (!runtimeContext) return await notFound(event, 'RECOMMENDATION_NOT_FOUND', 'apiErrors.admin_common.not_found')
  const grant = await resolveAssignedItemGrant(
    actor.auth.userId,
    'commonrecommendation',
    recommendationId,
    event.context.$db
  )
  const owner = grant
    ? await resolveEntityAssignmentOwner(event.context.$db, 'commonrecommendation', recommendationId)
    : null
  const hasUpdateRole = owner
    ? await canAccessEntityAssignmentOwner(actor.auth, owner, 'update', event.context.$db)
    : false
  let hasAgreementViewerAccess = false
  let hasExactApprovalAccess = false
  let approvalSubmission: {
    approval_submission_packet: Database['Funding_Case_Agreement_Approval_Submission']['egcs_fc_packet'] | null
    approval_submission_hash: string | null
    approval_submission_submitted_at: Date | null
  } = {
    approval_submission_packet: null,
    approval_submission_hash: null,
    approval_submission_submitted_at: null
  }
  if (row.workflow_run_id && row.workflow_entity_type && row.workflow_entity_id) {
    const runtimeContext = await resolveCompletionRuntimeEntityFromEntity(
      event.context.$db,
      row.workflow_entity_type,
      row.workflow_entity_id
    )
    const agreementContext = runtimeContext?.agreementId
      ? await resolveAgreementScopeContext(runtimeContext.agreementId, event.context.$db)
      : null
    hasAgreementViewerAccess = agreementContext
      ? await canAccessAgreement(actor.auth, 'read', agreementContext.scope, event.context.$db)
      : false
    if (!hasAgreementViewerAccess) {
      hasExactApprovalAccess = Boolean(await event.context.$db.selectFrom('Common_Approval')
        .innerJoin('Common_User', 'Common_User.id', 'Common_Approval.egcs_cn_assigneduser')
        .innerJoin('Common_Routing_Slip', 'Common_Routing_Slip.id', 'Common_Approval.egcs_cn_routingslip')
        .innerJoin('Common_Runtime_Item as Routing_Item', 'Routing_Item.id', 'Common_Routing_Slip.egcs_cn_runtimeitem')
        .select('Common_Approval.id')
        .where('Common_User.egcs_cn_authuserid', '=', actor.auth.userId)
        .where('Common_User._deleted', '=', false)
        .where('Common_Routing_Slip.egcs_cn_entitytype', '=', 'commonrecommendation')
        .where('Common_Routing_Slip.egcs_cn_entityid', '=', recommendationId)
        .where('Common_Routing_Slip._deleted', '=', false)
        .where('Routing_Item.egcs_cn_runtime', '=', row.runtimeId)
        .where('Routing_Item.egcs_cn_parentruntimeitem', '=', row.runtimeItemId)
        .where('Routing_Item.egcs_cn_kind', '=', 'routing_slip')
        .where('Routing_Item._deleted', '=', false)
        .executeTakeFirst())
    }
    if (hasAgreementViewerAccess || hasExactApprovalAccess) {
      const submission = await event.context.$db.selectFrom('Funding_Case_Agreement_Approval_Submission')
        .select([
          'egcs_fc_packet as approval_submission_packet',
          'egcs_fc_canonicalhash as approval_submission_hash',
          'egcs_fc_submittedat as approval_submission_submitted_at'
        ])
        .where('egcs_fc_workflowrun', '=', row.workflow_run_id)
        .executeTakeFirst()
      if (submission) approvalSubmission = submission
    }
  }
  if (!hasExactApprovalAccess) await authorizeReviewRuntimeAction(event, 'read_assessment', runtimeContext)
  return { actor, row, runtimeContext, grant, hasUpdateRole, approvalSubmission }
}
