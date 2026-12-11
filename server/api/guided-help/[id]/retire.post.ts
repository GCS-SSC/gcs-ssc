import { defineEventHandler, getRouterParam } from 'h3'
import { retireGuidedHelp } from '~~/server/utils/guided-help'

export default defineEventHandler(async event => {
  return retireGuidedHelp(event, getRouterParam(event, 'id') ?? '')
})
