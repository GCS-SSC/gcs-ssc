import { getRouterParam, type H3Event } from 'h3'
import type { Kysely } from 'kysely'
import type { z } from 'zod'
import type { Database } from '~~/shared/types/database'
import { badRequest, notFound } from './api-errors'
import { readValidatedBodyI18n } from './api-validate'
import {
  resolveTransferPaymentStreamScopeContext,
  type TransferPaymentAmendmentTypeScopeContext
} from './transfer-payment-amendment-types'
import { throwIfTransferPaymentUniqueConstraintError } from './transfer-payment-unique-constraint-errors'
import { isPositivePostgresBigintText } from '~~/shared/utils/database-id'

interface TransferPaymentStreamSetupRouteIds {
  profileId: string
  streamId: string
  childId: string
}

type ResolveTransferPaymentStreamContext = (
  profileId: string,
  streamId: string,
  db: Kysely<Database>
) => Promise<TransferPaymentAmendmentTypeScopeContext | null>

interface PrepareTransferPaymentStreamSetupPatchRouteOptions {
  childParam: string
  resolveStreamContext?: ResolveTransferPaymentStreamContext
}

interface TransferPaymentStreamSetupPatchRouteContext extends TransferPaymentStreamSetupRouteIds {
  streamContext: TransferPaymentAmendmentTypeScopeContext
}

const isTransferPaymentStreamSetupRouteIds = (value: unknown): value is TransferPaymentStreamSetupRouteIds => {
  return typeof value === 'object'
    && value !== null
    && 'profileId' in value
    && 'streamId' in value
    && 'childId' in value
    && typeof value.profileId === 'string'
    && typeof value.streamId === 'string'
    && typeof value.childId === 'string'
}

export const isTransferPaymentStreamSetupPatchRouteContext = (value: unknown): value is TransferPaymentStreamSetupPatchRouteContext => {
  return isTransferPaymentStreamSetupRouteIds(value)
    && 'streamContext' in value
    && typeof value.streamContext === 'object'
    && value.streamContext !== null
}

export const requireTransferPaymentStreamSetupRouteIds = async (
  event: H3Event,
  childParam: string
): Promise<unknown> => {
  const profileId = getRouterParam(event, 'id')
  const streamId = getRouterParam(event, 'streamId')
  const childId = getRouterParam(event, childParam)

  if (!profileId || !streamId || !childId) {
    return await badRequest(event, 'MISSING_IDS', 'apiErrors.request.missing_ids')
  }
  if (
    !isPositivePostgresBigintText(profileId)
    || !isPositivePostgresBigintText(streamId)
    || !isPositivePostgresBigintText(childId)
  ) {
    return await notFound(event, 'TRANSFER_PAYMENT_STREAM_SETUP_NOT_FOUND', 'apiErrors.request.not_found')
  }

  return { profileId, streamId, childId }
}

export const prepareTransferPaymentStreamSetupPatchRoute = async (
  event: H3Event,
  db: Kysely<Database>,
  options: PrepareTransferPaymentStreamSetupPatchRouteOptions
): Promise<unknown> => {
  const ids = await requireTransferPaymentStreamSetupRouteIds(event, options.childParam)
  if (!isTransferPaymentStreamSetupRouteIds(ids)) {
    return ids
  }

  const resolveStreamContext = options.resolveStreamContext ?? resolveTransferPaymentStreamScopeContext
  const streamContext = await resolveStreamContext(ids.profileId, ids.streamId, db)

  if (!streamContext) {
    return await notFound(event, 'TRANSFER_PAYMENT_STREAM_NOT_FOUND', 'apiErrors.transfer_payment.stream_not_found')
  }

  return {
    ...ids,
    streamContext
  }
}

export const assertTransferPaymentStreamSetupExists = async <T>(
  event: H3Event,
  query: Promise<T | undefined>,
  code: string,
  key: string
): Promise<T> => {
  const row = await query

  if (!row) {
    return await notFound(event, code, key)
  }

  return row
}

export const readTransferPaymentStreamSetupPatchBody = async <TSchema extends z.ZodTypeAny>(
  event: H3Event,
  schema: TSchema
): Promise<z.infer<TSchema>> => {
  const payload = await readValidatedBodyI18n(event, schema)
  if (typeof payload === 'object' && payload !== null && Object.keys(payload).length === 0) {
    return await badRequest(event, 'NO_UPDATABLE_FIELDS', 'apiErrors.request.no_updatable_fields')
  }
  return payload
}

export const executeTransferPaymentStreamSetupUpdate = async <T>(
  event: H3Event,
  query: Promise<T>
): Promise<T> => {
  try {
    return await query
  } catch (error) {
    return await throwIfTransferPaymentUniqueConstraintError(event, error)
  }
}
