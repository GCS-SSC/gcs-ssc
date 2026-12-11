import type { H3Event } from 'h3'
import type { Transaction } from 'kysely'
import type { Database } from '~~/shared/types/database'
import { forbidden, notFound, throwApiError } from '~~/server/utils/api-errors'
import { resolveCurrentCommonUser, listAgencyScopedCommonUsers } from '~~/server/utils/additional-reviewer-runtime'
import { resolveApprovalActionContext } from '~~/server/utils/review-approval-runtime'
import { resolveApprovalRuntimeAgencyProjection } from '~~/server/utils/approval-runtime'
import { isActiveGroupMember, lockActiveGroupMember } from '~~/server/utils/groups'
import {
  isEntityAssignmentRosterWorkable, resolveAgencyValidEntityAssigneeIdsWithDb,
  resolveAssignmentCommonUserId
} from '~~/server/utils/entity-assignment'
import { resolveFundingCaseScope } from '~~/server/utils/funding-case'
import { requireFreshAuthContext } from './authorize'

export const prepareApprovalGroupClaim = async (event: H3Event, id: string) => {
  const context = await resolveApprovalActionContext(event.context.$db, id)
  if (!context) return await notFound(event, 'APPROVAL_NOT_FOUND', 'apiErrors.admin_common.not_found')
  const projected = await resolveApprovalRuntimeAgencyProjection(event, context.runtimeEntity)
  if (!projected?.schemaAgencyId) return await forbidden(event)
  return { entityType: context.runtimeEntity.entityType, entityId: context.runtimeEntity.entityId, schemaAgencyId: projected.schemaAgencyId }
}

export const authorizeApprovalGroupClaim = async (
  event: H3Event,
  trx: Transaction<Database>,
  id: string,
  target: Awaited<ReturnType<typeof prepareApprovalGroupClaim>>
) => {
  await requireFreshAuthContext(event, trx)
  const approval = await trx.selectFrom('Common_Approval')
    .innerJoin('Common_Runtime_Item as Step_Item', 'Step_Item.id', 'Common_Approval.egcs_cn_runtimeitem')
    .innerJoin('Common_Routing_Slip', 'Common_Routing_Slip.id', 'Common_Approval.egcs_cn_routingslip')
    .innerJoin('Common_Runtime_Item as Routing_Item', 'Routing_Item.id', 'Common_Routing_Slip.egcs_cn_runtimeitem')
    .select(['Common_Approval.egcs_cn_assignedgroup', 'Common_Approval.egcs_cn_assigneduser',
      'Common_Approval.egcs_cn_approvalvalue', 'Step_Item.egcs_cn_state as stepState',
      'Routing_Item.egcs_cn_state as routingState'])
    .where('Common_Approval.id', '=', id).where('Common_Routing_Slip._deleted', '=', false)
    .forUpdate(['Routing_Item', 'Step_Item', 'Common_Approval']).executeTakeFirst()
  if (!approval) return await notFound(event, 'APPROVAL_NOT_FOUND', 'apiErrors.admin_common.not_found')
  if (!approval.egcs_cn_assignedgroup || approval.egcs_cn_assigneduser
    || approval.egcs_cn_approvalvalue !== null || approval.stepState !== 'awaiting_action'
    || approval.routingState !== 'awaiting_action') {
    return await throwApiError(event, { statusCode: 409, code: 'GROUP_WORK_ALREADY_CLAIMED', key: 'apiErrors.request.invalid_status' })
  }
  const freshContext = await resolveApprovalActionContext(trx, id)
  if (!freshContext || freshContext.runtimeEntity.entityType !== target.entityType
    || freshContext.runtimeEntity.entityId !== target.entityId) return await forbidden(event)
  const actor = await resolveCurrentCommonUser(event, trx)
  if (!actor || !await isActiveGroupMember(trx, String(approval.egcs_cn_assignedgroup), actor.id)) return await forbidden(event)
  const group = await trx.selectFrom('Common_Group').select('egcs_cn_agency')
    .where('id', '=', String(approval.egcs_cn_assignedgroup)).where('_deleted', '=', false).executeTakeFirst()
  if (!group || String(group.egcs_cn_agency) !== target.schemaAgencyId) return await forbidden(event)
  const agencyUsers = await listAgencyScopedCommonUsers(trx, target.schemaAgencyId)
  if (!agencyUsers.some(user => user.id === actor.id)) return await forbidden(event)
  return { actorId: actor.id, groupId: String(approval.egcs_cn_assignedgroup) }
}

export const authorizeFundingIntakeGroupClaim = async (event: H3Event, trx: Transaction<Database>, id: string) => {
  const auth = await requireFreshAuthContext(event, trx)
  const intake = await trx.selectFrom('Funding_Case_Intake_Profile')
    .innerJoin('Common_Status as status', 'status.id', 'Funding_Case_Intake_Profile.egcs_fi_status')
    .select(['egcs_fi_group', 'egcs_fi_groupclaimedby', 'status.egcs_cn_isintakesubmitted', 'egcs_fi_submissionrevision', 'egcs_fi_return'])
    .where('Funding_Case_Intake_Profile.id', '=', id).where('Funding_Case_Intake_Profile._deleted', '=', false)
    .where('status._deleted', '=', false).forUpdate('Funding_Case_Intake_Profile').executeTakeFirst()
  if (!intake) return await notFound(event, 'FUNDING_CASE_INTAKE_NOT_FOUND', 'apiErrors.admin_common.not_found')
  const scope = await resolveFundingCaseScope(trx, id)
  if (!scope || !auth.userAbilities.authorize('funding_case', 'update', scope.scope)) return await forbidden(event)
  const submittedReceipt = intake.egcs_cn_isintakesubmitted && intake.egcs_fi_submissionrevision !== null && !intake.egcs_fi_return
  if (!submittedReceipt && !await isEntityAssignmentRosterWorkable(trx, 'fundingcaseintake', id)) {
    return await throwApiError(event, { statusCode: 409, code: 'ASSIGNMENT_ROSTER_LOCKED', key: 'apiErrors.request.invalid_status' })
  }
  if (!intake.egcs_fi_group || intake.egcs_fi_groupclaimedby) {
    return await throwApiError(event, { statusCode: 409, code: 'GROUP_WORK_ALREADY_CLAIMED', key: 'apiErrors.request.invalid_status' })
  }
  const actorId = await resolveAssignmentCommonUserId(trx, auth.userId)
  if (!actorId || !await lockActiveGroupMember(trx, String(intake.egcs_fi_group), actorId)) return await forbidden(event)
  const group = await trx.selectFrom('Common_Group').select('egcs_cn_agency')
    .where('id', '=', String(intake.egcs_fi_group)).where('_deleted', '=', false).executeTakeFirst()
  if (!group || String(group.egcs_cn_agency) !== scope.agencyId) return await forbidden(event)
  const eligible = await resolveAgencyValidEntityAssigneeIdsWithDb(trx, 'fundingcaseintake', id, [actorId])
  if (!eligible.has(actorId)) return await forbidden(event)
  return { actorId, groupId: String(intake.egcs_fi_group) }
}
