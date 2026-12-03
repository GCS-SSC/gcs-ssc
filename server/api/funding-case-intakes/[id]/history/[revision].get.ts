import { defineEventHandler, getRouterParam, setResponseHeader } from 'h3'
import { authorizeIntakeRequests } from '~~/server/utils/agreement-requests'
import { executeFreshReadSnapshot } from '~~/server/utils/fresh-read-snapshot'
import { readIntakeHistoryRevision } from '~~/server/utils/intake-request-history'

export default defineEventHandler(async event => await executeFreshReadSnapshot(event, async () => {
  const prepared = await authorizeIntakeRequests(event, 'read')
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  return await readIntakeHistoryRevision(event, prepared, getRouterParam(event, 'revision') ?? '')
}, { authorization: 'snapshot' }))
