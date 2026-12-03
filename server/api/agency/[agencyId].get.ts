import { defineEventHandler, getRouterParam } from 'h3'
import { authorize, requireAuthContext } from '~~/server/utils/authorize'
import { withActiveAgencyReadTransaction } from '~~/server/utils/agency-auth'
import { isPositivePostgresBigintText } from '~~/shared/utils/database-id'

export default defineEventHandler(async event => {
  await requireAuthContext(event)
  const id = getRouterParam(event, 'agencyId')
  if (!id) {
    return await badRequest(event, 'MISSING_ID', 'apiErrors.request.missing_id')
  }
  if (!isPositivePostgresBigintText(id)) {
    return await notFound(event, 'AGENCY_NOT_FOUND', 'apiErrors.agency.not_found')
  }
  await authorize(event, 'agency', 'read', { type: 'agency', agencyId: id })

  return await withActiveAgencyReadTransaction(event, id, async trx => await trx
    .selectFrom('Agency_Profile')
    .selectAll()
    .where('id', '=', id)
    .where('_deleted', '=', false)
    .executeTakeFirstOrThrow())
})
