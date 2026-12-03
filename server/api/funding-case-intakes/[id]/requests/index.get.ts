import { defineEventHandler, setResponseHeader } from 'h3'
import { authorizeIntakeRequests, listIntakeRequests } from '~~/server/utils/agreement-requests'
import { executeFreshReadSnapshot } from '~~/server/utils/fresh-read-snapshot'

export default defineEventHandler(async event => await executeFreshReadSnapshot(event, async () => {
  const prepared = await authorizeIntakeRequests(event, 'read')
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  return await listIntakeRequests(event, prepared)
}, { authorization: 'snapshot' }))
