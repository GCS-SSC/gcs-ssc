import { captureParsedAuditRequestBody } from './audit-request'
import { getQuery, type H3Event } from 'h3'
import { readGcsExtensionRequestBody } from '@gcs-ssc/extensions/server'
import type { z } from 'zod'
import { ZodError } from 'zod'
import { validationError } from './api-errors'
import { stripCatalogCacheRequestMetadata } from './catalog-cache'

export const parseI18n = async <TSchema extends z.ZodTypeAny>(
  event: H3Event,
  schema: TSchema,
  input: unknown
): Promise<z.infer<TSchema>> => {
  try {
    return await schema.parseAsync(input)
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return await validationError(event, error)
    }

    throw error
  }
}

export const readValidatedBodyI18n = async <TSchema extends z.ZodTypeAny>(
  event: H3Event,
  schema: TSchema
): Promise<z.infer<TSchema>> => {
  const body = await readGcsExtensionRequestBody(event)
  await captureParsedAuditRequestBody(event, body)
  return await parseI18n(event, schema, body)
}

export const getValidatedQueryI18n = async <TSchema extends z.ZodTypeAny>(
  event: H3Event,
  schema: TSchema
): Promise<z.infer<TSchema>> => {
  stripCatalogCacheRequestMetadata(event)
  const query = getQuery(event)
  return await parseI18n(event, schema, query)
}
