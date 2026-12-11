import { defineEventHandler } from 'h3'
import { requireAuthContext } from '~~/server/auth/authorize'
import { getValidatedQueryI18n } from '~~/server/utils/api-validate'
import { GroupWorkQuerySchema, queryGroupWorkForRequest } from '~~/server/utils/group-work-query'

export default defineEventHandler(async event => {
  await requireAuthContext(event)
  const query = await getValidatedQueryI18n(event, GroupWorkQuerySchema)
  return await queryGroupWorkForRequest(event, query)
})
