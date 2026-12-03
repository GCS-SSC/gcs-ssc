import { defineEventHandler, getRouterParam } from 'h3'
import {
  authorizeActiveAgencyLineItem,
  softDeleteActiveAgencyLineItem
} from '~~/server/utils/agency-auth'

export default defineEventHandler(async event => {
  const db = event.context.$db
  const id = getRouterParam(event, 'id')
  if (!id) {
    return await badRequest(event, 'MISSING_ID', 'apiErrors.request.missing_id')
  }
  const context = await authorizeActiveAgencyLineItem(
    event,
    id,
    'delete',
    { code: 'LINE_ITEM_NOT_FOUND', key: 'apiErrors.agency.line_item_not_found' }
  )
  const deleted = await db.transaction().execute(async trx =>
    await softDeleteActiveAgencyLineItem(event, trx, id, context)
  )
  if (!deleted) {
    return await notFound(event, 'LINE_ITEM_NOT_FOUND', 'apiErrors.agency.line_item_not_found')
  }
  return { success: true }
})
