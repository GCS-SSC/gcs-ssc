import { defineEventHandler, getRouterParam } from 'h3'
import {
  authorizeActiveAgencyCostCategory,
  softDeleteActiveAgencyCostCategory
} from '~~/server/utils/agency-auth'

export default defineEventHandler(async event => {
  const db = event.context.$db
  const id = getRouterParam(event, 'id')
  if (!id) {
    return await badRequest(event, 'MISSING_ID', 'apiErrors.request.missing_id')
  }
  const { agencyId } = await authorizeActiveAgencyCostCategory(
    event,
    id,
    'delete',
    { code: 'COST_CATEGORY_NOT_FOUND', key: 'apiErrors.agency.cost_category_not_found' }
  )
  const deleted = await db.transaction().execute(async trx =>
    await softDeleteActiveAgencyCostCategory(event, trx, id, agencyId)
  )
  if (!deleted) {
    return await notFound(event, 'COST_CATEGORY_NOT_FOUND', 'apiErrors.agency.cost_category_not_found')
  }
  return { success: true }
})
