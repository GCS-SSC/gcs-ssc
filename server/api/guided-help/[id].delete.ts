import { defineEventHandler, getRouterParam } from 'h3'
import { deleteGuidedHelp } from '~~/server/utils/guided-help'

export default defineEventHandler(async event => {
  return deleteGuidedHelp(event, getRouterParam(event, 'id') ?? '')
})
