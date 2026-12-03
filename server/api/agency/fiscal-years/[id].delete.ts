import { defineEventHandler, getRouterParam } from 'h3'
import {
  authorizeActiveAgencySubentity,
  softDeleteActiveAgencySubentity
} from '~~/server/utils/agency-auth'
import { assertAgencyFiscalYearNotInUse } from '~~/server/utils/agency-fiscal-year-integrity'

export default defineEventHandler(async event => {
  const db = event.context.$db
  const id = getRouterParam(event, 'id')
  if (!id) {
    return await badRequest(event, 'MISSING_ID', 'apiErrors.request.missing_id')
  }
  const { agencyId } = await authorizeActiveAgencySubentity(
    event,
    'Agency_Fiscal_Year',
    id,
    'delete',
    { code: 'FISCAL_YEAR_NOT_FOUND', key: 'apiErrors.agency.fiscal_year_not_found' }
  )
  const deleted = await db.transaction().execute(async trx =>
    await softDeleteActiveAgencySubentity(
      event, trx, 'Agency_Fiscal_Year', id, agencyId,
      async lockedTrx => await assertAgencyFiscalYearNotInUse(event, lockedTrx, id)
    )
  )
  if (!deleted) {
    return await notFound(event, 'FISCAL_YEAR_NOT_FOUND', 'apiErrors.agency.fiscal_year_not_found')
  }
  return { success: true }
})
