import { defineEventHandler, getRouterParam } from 'h3'
import {
  authorizeActiveAgencySubentity,
  softDeleteActiveAgencySubentity
} from '~~/server/utils/agency-auth'

export default defineEventHandler(async event => {
  const db = event.context.$db
  const id = getRouterParam(event, 'id')
  if (!id) {
    return await badRequest(event, 'MISSING_ID', 'apiErrors.request.missing_id')
  }
  const { agencyId } = await authorizeActiveAgencySubentity(
    event,
    'Agency_Approval_Behalf_Type',
    id,
    'delete',
    {
      code: 'APPROVAL_BEHALF_TYPE_NOT_FOUND',
      key: 'apiErrors.agency.approval_behalf_type_not_found'
    }
  )
  const deleted = await db.transaction().execute(async trx =>
    await softDeleteActiveAgencySubentity(event, trx, 'Agency_Approval_Behalf_Type', id, agencyId)
  )
  if (!deleted) {
    return await notFound(event, 'APPROVAL_BEHALF_TYPE_NOT_FOUND', 'apiErrors.agency.approval_behalf_type_not_found')
  }
  return { success: true }
})
