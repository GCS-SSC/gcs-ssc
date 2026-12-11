import { defineEventHandler, getQuery } from 'h3'
import { listSharedGuidedHelp } from '~~/server/utils/guided-help'

export default defineEventHandler(async event => {
  const query = getQuery(event)
  return listSharedGuidedHelp(event, typeof query.agencyId === 'string' ? query.agencyId : '')
})
