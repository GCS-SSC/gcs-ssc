import { defineEventHandler } from 'h3'
import { PaginationSchema } from '~~/shared/types/schemas'
import { authorize, resolveAnyAgency } from '~~/server/utils/authorize'
import { listAgenciesForRoute } from '~~/server/utils/agency-list-route'

export default defineEventHandler(async event => {
  const db = event.context.$db
  const authContext = await authorize(
    event,
    'agency',
    'read',
    resolveAnyAgency(event.context.$db)
  )
  const query = await getValidatedQueryI18n(event, PaginationSchema)

  return await listAgenciesForRoute(db, authContext, query)
})
