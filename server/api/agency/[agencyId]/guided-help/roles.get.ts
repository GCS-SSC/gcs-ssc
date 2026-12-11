import { defineEventHandler, getRouterParam } from 'h3'
import { listGuidedHelpRoles } from '~~/server/utils/guided-help'

export default defineEventHandler(async event => {
  return listGuidedHelpRoles(event, getRouterParam(event, 'agencyId') ?? '')
})
