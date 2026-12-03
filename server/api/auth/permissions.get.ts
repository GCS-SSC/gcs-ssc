import { defineEventHandler } from 'h3'
import { authorize } from '~~/server/utils/authorize'

export default defineEventHandler(async event => {
  const context = await authorize(event, 'system', 'read', async () => ({ bypass: true }))
  return { grants: context.userAbilities.getGrants() }
})
