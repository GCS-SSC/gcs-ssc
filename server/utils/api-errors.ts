import { createError, type H3Event } from 'h3'
import { useTranslation } from '@intlify/h3'
import type { ZodError } from 'zod'
import { resolveZodIssuePresentation, localizeBilingualIssueParams } from '../../shared/utils/zod-i18n'
import { ApiErrorTranslationSchema, type ApiErrorTranslation } from '../../shared/types/schemas/api-error'
import { resolveRequestLocale } from './request-locale'

export interface ApiErrorDetail {
  translation?: ApiErrorTranslation
  path: string
  message: string
  code?: string
}

export interface ApiErrorData {
  translation?: ApiErrorTranslation
  message: string
  code: string
  details?: ApiErrorDetail[]
  warnings?: unknown[]
}

interface ThrowApiErrorOptions {
  statusCode: number
  code: string
  key?: string
  message?: string
  params?: Record<string, unknown>
  details?: ApiErrorDetail[]
  warnings?: unknown[]
}

const translate = async (event: H3Event, key: string, params?: Record<string, unknown>): Promise<string> => {
  const t = await useTranslation(event)
  return t(key, params ?? {})
}

export const throwApiError = async (event: H3Event, options: ThrowApiErrorOptions): Promise<never> => {
  const key = options.key ?? 'common.unknown_error'
  const message = options.message ?? await translate(event, key, options.params)
  const presentation = ApiErrorTranslationSchema.safeParse({ key, params: options.params })
  const translation = options.message === undefined && presentation.success ? presentation.data : undefined
  throw createError({
    statusCode: options.statusCode,
    message,
    data: {
      message,
      ...(translation ? { translation } : {}),
      code: options.code,
      details: options.details,
      warnings: options.warnings
    } satisfies ApiErrorData
  })
}

export const unauthorized = async (event: H3Event): Promise<never> => {
  return await throwApiError(event, {
    statusCode: 401,
    code: 'AUTH_UNAUTHORIZED',
    key: 'apiErrors.auth.unauthorized'
  })
}

export const forbidden = async (event: H3Event): Promise<never> => {
  return await throwApiError(event, {
    statusCode: 403,
    code: 'AUTH_FORBIDDEN',
    key: 'apiErrors.auth.forbidden'
  })
}

export const badRequest = async (
  event: H3Event,
  code: string,
  key: string,
  params?: Record<string, unknown>
): Promise<never> => {
  return await throwApiError(event, {
    statusCode: 400,
    code,
    key,
    params
  })
}

export const notFound = async (
  event: H3Event,
  code: string,
  key: string,
  params?: Record<string, unknown>
): Promise<never> => {
  return await throwApiError(event, {
    statusCode: 404,
    code,
    key,
    params
  })
}

export const validationError = async (event: H3Event, error: ZodError): Promise<never> => {
  return await throwApiError(event, {
    statusCode: 400,
    code: 'VALIDATION_FAILED',
    key: 'apiErrors.validation.failed',
    details: await resolveValidationDetails(event, error)
  })
}

export const resolveValidationDetails = async (event: H3Event, error: ZodError): Promise<ApiErrorDetail[]> => {
  const t = await useTranslation(event)
  const locale = resolveRequestLocale(event)
  return error.issues.map(issue => ({
    path: issue.path.join('.'),
    code: issue.code,
    ...resolveZodIssuePresentation(issue.message, issue, (key, params) => t(
      key,
      localizeBilingualIssueParams(params ?? {}, locale)
    ))
  }))
}
