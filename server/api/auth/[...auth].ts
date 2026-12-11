import { withAnonymousAudit } from '@gcs-ssc-portal-portail/audit/kysely'
import { defineEventHandler, toWebRequest } from 'h3'
import { auth } from '~~/server/utils/auth'

export default defineEventHandler((event) => {
  return withAnonymousAudit(event.context.auditRequestId ?? null, () => auth.handler(toWebRequest(event)), event.context.accessLogRequest)
})
