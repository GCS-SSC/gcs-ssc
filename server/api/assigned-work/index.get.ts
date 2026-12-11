import { defineEventHandler } from 'h3'
import { requireAuthContext } from '~~/server/auth/authorize'
import { queryAssignedWorkForRequest } from '~~/server/utils/assigned-work-request'
import { AssignedWorkQuerySchema } from '~~/shared/types/schemas'

export default defineEventHandler(async event => {
  await requireAuthContext(event)
  const query = await getValidatedQueryI18n(event, AssignedWorkQuerySchema)
  return await queryAssignedWorkForRequest(event, query)
})
