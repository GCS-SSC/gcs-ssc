import { defineEventHandler, type H3Event } from 'h3'
import { throwApiError } from '../utils/api-errors'
import { getMigrationReadiness } from '../utils/migration-readiness'
import { startupUnavailable } from '../utils/startup-unavailable'

const healthUnavailable = async (event: H3Event): Promise<never> => await throwApiError(event, {
  statusCode: 503,
  code: 'HEALTH_UNAVAILABLE',
  key: 'apiErrors.health.unavailable'
})

export default defineEventHandler(async (event) => {
  const readiness = getMigrationReadiness()
  if (readiness !== 'ready') {
    return await startupUnavailable(event)
  }
  try {
    await event.context.$dbHealthCheck()
    return { status: 'ok' }
  } catch {
    return await healthUnavailable(event)
  }
})
