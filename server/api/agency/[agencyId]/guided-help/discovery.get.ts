import { defineEventHandler, getQuery, getRouterParam } from 'h3'
import { discoverGuidedHelp } from '~~/server/utils/guided-help'

export default defineEventHandler(async event => {
  const query = getQuery(event)
  return discoverGuidedHelp(event, getRouterParam(event, 'agencyId') ?? '', typeof query.view === 'string' ? query.view : '', typeof query.reviewId === 'string' ? query.reviewId : undefined, typeof query.agreementId === 'string' ? query.agreementId : undefined)
})
