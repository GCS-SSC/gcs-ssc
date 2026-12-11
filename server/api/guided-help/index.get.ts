import { defineEventHandler, getQuery } from 'h3'
import { listGuidedHelp } from '~~/server/utils/guided-help'

export default defineEventHandler(async event => {
  const query = getQuery(event)
  return listGuidedHelp(event, typeof query.agencyId === 'string' ? query.agencyId : null)
})
