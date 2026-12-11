import { defineEventHandler, getRouterParam } from 'h3'
import { readGuidedHelpCatalog } from '~~/server/utils/guided-help'

export default defineEventHandler(async event => {
  return readGuidedHelpCatalog(event, getRouterParam(event, 'agencyId') ?? '', getRouterParam(event, 'catalogId') ?? '')
})
