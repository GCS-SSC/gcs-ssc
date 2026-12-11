import { defineEventHandler } from 'h3'
import { notFound } from '~~/server/utils/api-errors'
import { getValidatedQueryI18n } from '~~/server/utils/api-validate'
import { listAgencyScopedCommonUsers } from '~~/server/utils/additional-reviewer-runtime'
import {
  listActiveCommonUsersForProponentAssignments,
  resolveAgencyValidEntityAssigneeIdsWithDb,
  resolveEntityAssignmentOwner
} from '~~/server/utils/entity-assignment'
import { authorizeWorkflowOwnerCandidateLookup } from '~~/server/utils/workflow-runtime-authorization'
import { WorkflowOwnerCandidatesQuerySchema } from '~~/shared/types/schemas/workflow'
import { resolveExtensionEntityAssignmentOwner } from '~~/server/utils/extension-entity-assignment'
import { resolveExtensionEligibleAssigneeIds } from '~~/server/utils/extension-lifecycle-context'
import type { AssignableEntityType } from '~~/shared/types/database'

export default defineEventHandler(async event => {
  const query = await getValidatedQueryI18n(event, WorkflowOwnerCandidatesQuerySchema)
  const { context, extensionRuntime } = await authorizeWorkflowOwnerCandidateLookup(event, query)
  const owner = extensionRuntime
    ? resolveExtensionEntityAssignmentOwner(extensionRuntime)
    : await resolveEntityAssignmentOwner(event.context.$db, context.entityType as AssignableEntityType, context.entityId)
  if (!owner) return await notFound(event, 'ASSIGNMENT_TARGET_NOT_FOUND', 'apiErrors.request.not_found')
  const users = !extensionRuntime && owner.kind === 'applicant_recipient'
    ? await listActiveCommonUsersForProponentAssignments(event.context.$db)
    : await listAgencyScopedCommonUsers(event.context.$db, owner.agencyId)
  const eligibleIds = extensionRuntime
    ? await resolveExtensionEligibleAssigneeIds(event.context.$db, extensionRuntime, users.map(user => user.id))
    : await resolveAgencyValidEntityAssigneeIdsWithDb(
        event.context.$db, context.entityType as AssignableEntityType, context.entityId, users.map(user => user.id)
      )
  const items = users.filter(user => eligibleIds.has(user.id)).map(user => ({
    id: user.id, egcs_cn_name_en: user.name, egcs_cn_name_fr: user.name
  }))
  return { items, total: items.length, page: 1, limit: items.length }
})
