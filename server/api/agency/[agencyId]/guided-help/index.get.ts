import { defineEventHandler, getRouterParam } from 'h3'
import { listGuidedHelpCatalog } from '~~/server/utils/guided-help'

export default defineEventHandler(async event => {
  return listGuidedHelpCatalog(event, getRouterParam(event, 'agencyId') ?? '')
})
