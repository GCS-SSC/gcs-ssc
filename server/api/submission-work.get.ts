import { defineEventHandler } from 'h3'
import { requireAuthContext } from '~~/server/auth/authorize'
import { querySubmissionWorkForRequest } from '~~/server/utils/submission-work-query'
import { PaginationSchema } from '~~/shared/types/schemas'

const SubmissionWorkQuerySchema = PaginationSchema.pick({ page: true, limit: true })

export default defineEventHandler(async event => {
  await requireAuthContext(event)
  const query = await getValidatedQueryI18n(event, SubmissionWorkQuerySchema)
  return await querySubmissionWorkForRequest(event, query)
})
