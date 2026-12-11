import { defineEventHandler } from 'h3'
import { requireAuthContext } from '~~/server/auth/authorize'
import { getValidatedQueryI18n } from '~~/server/utils/api-validate'
import { querySearchForRequest } from '~~/server/utils/search-query'
import { SearchQuerySchema } from '~~/shared/types/schemas/search'

export default defineEventHandler(async event => {
  await requireAuthContext(event)
  const { search = '' } = await getValidatedQueryI18n(event, SearchQuerySchema)
  return await querySearchForRequest(event, search)
})
