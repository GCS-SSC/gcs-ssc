import type { H3Event } from 'h3'
import type { z } from 'zod'
import { resolveApprovalItemGrant } from '~~/server/auth'
import type { AuthContext } from '~~/server/auth/authorize'
import type { AssignableEntityType, Entity_Type } from '~~/shared/types/database'
import type { WorkflowOwnerCandidatesQuerySchema, WorkflowResumeSchema, WorkflowRuntimeQuerySchema } from '~~/shared/types/schemas/workflow'
import { isPositivePostgresBigintText } from '~~/shared/utils/database-id'
import { isAssignableEntityType } from '~~/shared/utils/entity-assignments'
import { resolveCurrentCommonUser } from './additional-reviewer-runtime'
import { forbidden, notFound } from './api-errors'
import { resolveCompletionRuntimeEntityFromEntity, respondCompletionRuntimeEntityNotFound } from './completion-runtime'
import { canManageEntityAssignments } from './entity-assignment'
import { canManageExtensionEntityAssignments } from './extension-entity-assignment'
import { authorizeExtensionLifecycleRead, resolveExtensionLifecycleRuntime } from './extension-lifecycle-runtime'
import { canAuthorizeWorkflowOwnerRecovery } from './review-runtime-access'
import { readWorkflowRuntimeConfiguration } from './workflow-runtime'

export const authorizeApprovalWorkflowRead = async (
  event: H3Event,
  auth: AuthContext,
  query: z.infer<typeof WorkflowRuntimeQuerySchema>
) => {
  if (query.purpose !== 'approval_submission') return await forbidden(event)

  const db = event.context.$db
  const target = await resolveCompletionRuntimeEntityFromEntity(db, query.entityType, query.entityId)
  if (!target) return await forbidden(event)

  const grant = await resolveApprovalItemGrant(auth.userId, query, db, { runtimeId: query.runtimeId })
  return grant ?? await forbidden(event)
}

const resolveWorkflowRecoveryTarget = async (
  event: H3Event,
  entityType: Entity_Type,
  entityId: string
) => {
  const extensionRuntime = entityType?.includes(':')
    ? await resolveExtensionLifecycleRuntime(event, entityType, entityId)
    : null
  const context = extensionRuntime?.context
    ?? await resolveCompletionRuntimeEntityFromEntity(event.context.$db, entityType, entityId)
  if (!context) return await respondCompletionRuntimeEntityNotFound(event, entityType)
  return { context, extensionRuntime }
}

export const authorizeWorkflowOwnerCandidateLookup = async (
  event: H3Event,
  query: z.infer<typeof WorkflowOwnerCandidatesQuerySchema>
) => {
  const { context, extensionRuntime } = await resolveWorkflowRecoveryTarget(event, query.entityType, query.entityId)
  if (extensionRuntime) await authorizeExtensionLifecycleRead(event, extensionRuntime)
  else if (!isAssignableEntityType(context.entityType)) return await forbidden(event)
  const actor = await resolveCurrentCommonUser(event)
  if (!actor) return await notFound(event, 'COMMON_USER_NOT_FOUND', 'apiErrors.admin_common.not_found')
  if (!isPositivePostgresBigintText(query.runtimeId)) {
    return await notFound(event, 'WORKFLOW_PAUSE_NOT_FOUND', 'apiErrors.admin_common.not_found')
  }
  const run = await event.context.$db.selectFrom('Common_Runtime')
    .innerJoin('Common_Workflow_Run', 'Common_Workflow_Run.id', 'Common_Runtime.id')
    .selectAll('Common_Runtime')
    .select(['Common_Workflow_Run.egcs_cn_completion', 'Common_Workflow_Run.egcs_cn_routing'])
    .where('Common_Runtime.id', '=', query.runtimeId)
    .where('Common_Runtime.egcs_cn_kind', '=', 'workflow')
    .where('Common_Runtime.egcs_cn_entitytype', '=', context.entityType)
    .where('Common_Runtime.egcs_cn_entityid', '=', context.entityId)
    .where('Common_Runtime.egcs_cn_purpose', '=', query.purpose)
    .where('Common_Runtime.egcs_cn_state', '=', 'paused')
    .where('Common_Runtime._deleted', '=', false).executeTakeFirst()
  if (!run) return await notFound(event, 'WORKFLOW_PAUSE_NOT_FOUND', 'apiErrors.admin_common.not_found')
  const blockers = await event.context.$db.selectFrom('Common_Workflow_Owner_Blocker').selectAll()
    .where('egcs_cn_workflowrun', '=', query.runtimeId).where('egcs_cn_resolvedat', 'is', null)
    .where('_deleted', '=', false).execute()
  const configuration = await readWorkflowRuntimeConfiguration(event.context.$db, run)
  const ordinaryActor = String(run.egcs_cn_initiatedby) === actor.id
    || blockers.some(blocker => String(blocker.egcs_cn_triggeredby) === actor.id)
  const canRedirect = blockers.every(blocker => configuration.members
    .find(member => member.memberId === String(blocker.egcs_cn_workflowsetupmember))?.allowOwnerRedirect)
  const hasWorkAuthority = await canAuthorizeWorkflowOwnerRecovery(event, context, extensionRuntime)
  const canManage = extensionRuntime
    ? extensionRuntime.loaded.definition.assignmentMode === 'independent'
      ? await canManageExtensionEntityAssignments(event, extensionRuntime)
      : await canManageEntityAssignments(
          event,
          extensionRuntime.lockedEntity.owner.owner === 'agreement' ? 'fundingcaseagreement' : 'applicantrecipient',
          extensionRuntime.lockedEntity.owner.ownerId
        )
    : await canManageEntityAssignments(event, context.entityType as AssignableEntityType, context.entityId)
  if (!hasWorkAuthority || (!canManage && !(ordinaryActor && canRedirect))) return await forbidden(event)
  return { context, extensionRuntime }
}

export const authorizeWorkflowOwnerResume = async (
  event: H3Event,
  target: Pick<z.infer<typeof WorkflowResumeSchema>, 'entityType' | 'entityId'>
) => {
  const { context, extensionRuntime } = await resolveWorkflowRecoveryTarget(event, target.entityType, target.entityId)
  if (extensionRuntime) await authorizeExtensionLifecycleRead(event, extensionRuntime)
  const actor = await resolveCurrentCommonUser(event)
  if (!actor) return await notFound(event, 'COMMON_USER_NOT_FOUND', 'apiErrors.admin_common.not_found')
  if (!await canAuthorizeWorkflowOwnerRecovery(event, context, extensionRuntime)) return await forbidden(event)
  return { context, extensionRuntime, actor }
}
