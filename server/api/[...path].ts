import { defineEventHandler } from 'h3'
import { notFound } from '~~/server/utils/api-errors'

export default defineEventHandler(async event => {
  return await notFound(event, 'RESOURCE_NOT_FOUND', 'apiErrors.request.not_found')
})
