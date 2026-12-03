import { defineEventHandler, getRequestURL } from 'h3'
import { requireAuthContext } from '~~/server/utils/authorize'
import { getMigrationReadiness } from '~~/server/utils/migration-readiness'
import { startupUnavailable } from '~~/server/utils/startup-unavailable'
import { requireBusinessRequestIntent } from '~~/server/utils/request-intent'

export default defineEventHandler(async event => {
  const path = getRequestURL(event).pathname
  if (path !== '/api/auth' && !path.startsWith('/api/')) {
    return
  }

  if (path !== '/api/health' && getMigrationReadiness() !== 'ready') {
    return await startupUnavailable(event)
  }

  const isBetterAuthProtocol = path === '/api/auth' || path.startsWith('/api/auth/')
  const isPublicEnumMetadata = path === '/api/metadata/enums'
  const isPublicHealthCheck = path === '/api/health'
  if (isBetterAuthProtocol || isPublicEnumMetadata || isPublicHealthCheck) {
    return
  }

  await requireBusinessRequestIntent(event)
  await requireAuthContext(event)
})
