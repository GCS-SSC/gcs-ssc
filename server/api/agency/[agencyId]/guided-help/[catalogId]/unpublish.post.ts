import { defineEventHandler, getRouterParam } from 'h3'
import { unpublishGuidedHelpCatalog } from '~~/server/utils/guided-help'

export default defineEventHandler(async event => {
  return unpublishGuidedHelpCatalog(event, getRouterParam(event, 'agencyId') ?? '', getRouterParam(event, 'catalogId') ?? '')
})
