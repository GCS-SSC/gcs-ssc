import { defineEventHandler, getRouterParam } from 'h3'
import { publishGuidedHelp } from '~~/server/utils/guided-help'

export default defineEventHandler(async event => {
  return publishGuidedHelp(event, getRouterParam(event, 'id') ?? '')
})
