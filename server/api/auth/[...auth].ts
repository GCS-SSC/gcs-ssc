import { withAnonymousAudit } from '~~/server/utils/audit-context'
import { defineEventHandler, toWebRequest } from 'h3'

// eslint-disable-next-line local/require-authorize -- Better Auth owns this delegated authentication protocol surface.
export default defineEventHandler((event) => {
  return withAnonymousAudit(event.context.auditRequestId ?? null, () => auth.handler(toWebRequest(event)), event.context.accessLogRequest)
})
