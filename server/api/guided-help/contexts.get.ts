import { defineEventHandler } from 'h3'
import { listGuidedHelpContexts } from '~~/server/utils/guided-help'

export default defineEventHandler(async event => {
  return listGuidedHelpContexts(event)
})
