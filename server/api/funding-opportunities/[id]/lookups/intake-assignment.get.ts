import { createError, defineEventHandler, getRouterParam } from 'h3'
import { requireAuthContext } from '~~/server/utils/authorize'
import { notFound } from '~~/server/utils/api-errors'
import { requireFundingOpportunityAccess } from '~~/server/utils/funding-case-access'
import { listIntakeAssignmentOptions } from '~~/server/utils/funding-opportunity-intake-assignment'

export default defineEventHandler(async event => {
  const id = getRouterParam(event, 'id')
  if (!id) return notFound(event, 'FUNDING_OPPORTUNITY_NOT_FOUND', 'apiErrors.admin_common.not_found')
  const auth = await requireAuthContext(event)
  const db = event.context.$db
  const scope = await requireFundingOpportunityAccess(event, id, 'update', db, auth)
  if (!auth.userAbilities.canManageAssignments('funding_case', scope.scope)) {
    throw createError({ statusCode: 403, message: 'Intake assignment settings are forbidden.' })
  }
  return listIntakeAssignmentOptions(db, scope.agencyId, scope.scope)
})
