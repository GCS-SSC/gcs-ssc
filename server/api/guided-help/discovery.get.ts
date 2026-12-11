import { defineEventHandler, getQuery } from 'h3'
import { discoverCollectionGuidedHelp } from '~~/server/utils/guided-help'

export default defineEventHandler(async event => {
  const query = getQuery(event)
  return discoverCollectionGuidedHelp(event, typeof query.view === 'string' ? query.view : '')
})
