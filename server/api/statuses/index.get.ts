import { defineEventHandler } from 'h3'
import { requireAuthContext } from '~~/server/auth/authorize'
import { statusCatalogService } from '~~/server/utils/status-catalog'

export default defineEventHandler(async event => {
  await requireAuthContext(event)
  const catalog = event.context.$statusCatalog ?? statusCatalogService
  return catalog ? await catalog.getAll(event.context.$db) : []
})
