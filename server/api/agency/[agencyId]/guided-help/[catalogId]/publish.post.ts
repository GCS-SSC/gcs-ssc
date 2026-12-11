import { defineEventHandler, getRouterParam } from 'h3'
import { publishGuidedHelpCatalog } from '~~/server/utils/guided-help'

export default defineEventHandler(async event => {
  return publishGuidedHelpCatalog(event, getRouterParam(event, 'agencyId') ?? '', getRouterParam(event, 'catalogId') ?? '')
})
