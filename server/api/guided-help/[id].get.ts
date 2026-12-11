import { defineEventHandler, getRouterParam } from 'h3'
import { readGuidedHelp } from '~~/server/utils/guided-help'

export default defineEventHandler(async event => {
  return readGuidedHelp(event, getRouterParam(event, 'id') ?? '')
})
