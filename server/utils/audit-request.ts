import { getQuery, getRouterParams, type H3Event } from 'h3'
import { readGcsExtensionRequestBody } from '@gcs-ssc/extensions/server'
import { getGcsExtensionByKey } from '#gcs-extensions/server-registry'
import type { GcsRegisteredExtension } from '../../shared/utils/extensions'
import { sanitizeAuditInput } from '@gcs-ssc-portal-portail/audit/kysely'

const querySnapshots = new WeakMap<H3Event, { path: string; query: unknown }>()
const agreementRequestsPath = /^\/api\/agreements\/[^/?]+\/requests\/[^/?]+\/[^/?]+(?:\/[^/?]+\/entries(?:\/([^/?]+))?)?\/?(?:\?|$)/

const intakeRequestsPath = /^\/api\/funding-case-intakes\/[^/?]+\/requests(?:\/[^/?]+\/entries(?:\/([^/?]+))?)?\/?(?:\?|$)/

const isCorrespondenceWrite = (event: H3Event): boolean => {
  if (event.method !== 'POST' && event.method !== 'PATCH') return false
  const route = agreementRequestsPath.exec(event.path) ?? intakeRequestsPath.exec(event.path)
  if (!route) return false
  const entryId = route[1]
  return event.method === 'POST' ? entryId === undefined : entryId !== undefined
}

const restrictRequestInputs = (event: H3Event): void => {
  event.context.auditRequestInputsRestricted = true
  if (Object.hasOwn(event.context, 'auditRequestBody')) event.context.auditRequestBody = { state: 'restricted' }
}

const freezeSnapshot = (value: unknown): unknown => {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freezeSnapshot(child)
    Object.freeze(value)
  }
  return value
}

const requestQuerySnapshot = (event: H3Event): unknown => {
  const path = event.path
  const cached = querySnapshots.get(event)
  if (cached?.path === path) return cached.query
  const query = freezeSnapshot(sanitizeAuditInput(getQuery(event)))
  querySnapshots.set(event, { path, query })
  return query
}

export const classifyExtensionAuditInputs = (event: H3Event, extension: Pick<GcsRegisteredExtension, 'requiredHostCapabilities'>): void => {
  if (extension.requiredHostCapabilities?.includes('extension-secrets')) {
    restrictRequestInputs(event)
  }
}

const requestInputsRestricted = (event: H3Event): boolean => {
  const extensionKey = /^\/api\/extensions\/([^/?]+)/.exec(event.path)?.[1]
  if (extensionKey) {
    let decodedKey: string
    try {
      decodedKey = decodeURIComponent(extensionKey)
    } catch {
      event.context.auditRequestInputsRestricted = true
      return true
    }
    const extension = getGcsExtensionByKey(decodedKey)
    if (extension) classifyExtensionAuditInputs(event, extension)
  }
  if (isCorrespondenceWrite(event)) restrictRequestInputs(event)
  if (/\/auth(?:\/|$)|secret|credential/i.test(event.path)) event.context.auditRequestInputsRestricted = true
  return event.context.auditRequestInputsRestricted === true
}

export const captureAuditRequestBody = (event: H3Event, body: unknown): void => {
  event.context.auditRequestBody = requestInputsRestricted(event) ? { state: 'restricted' } : sanitizeAuditInput(body)
}

export const captureParsedAuditRequestBody = async (event: H3Event, body: unknown): Promise<void> => {
  await readGcsExtensionRequestBody(event)
  captureAuditRequestBody(event, event.context.auditRequestBody ?? body)
}

export const auditRequestSnapshot = (event: H3Event) => {
  if (requestInputsRestricted(event)) {
    return { method: event.method, state: 'restricted' }
  }
  return {
    method: event.method,
    params: sanitizeAuditInput(getRouterParams(event)),
    query: requestQuerySnapshot(event),
    body: Object.hasOwn(event.context, 'auditRequestBody') ? event.context.auditRequestBody : { state: 'unavailable' }
  }
}
