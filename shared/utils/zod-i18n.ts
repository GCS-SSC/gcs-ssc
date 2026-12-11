import type { z } from 'zod'
import { ApiErrorTranslationSchema, type ApiErrorTranslation } from '@gcs-ssc-portal-portail/api-errors'

export type ZodTranslateFn = (key: string, params?: Record<string, unknown>) => string

export interface ZodIssueDetail {
  path: string
  message: string
  code: string
}

export type SupportedValidationLocale = 'en' | 'fr'

export const localizeBilingualIssueParams = (
  params: Record<string, unknown>,
  locale: SupportedValidationLocale
): Record<string, unknown> => {
  const localized = { ...params }

  const resolve = (base: string): unknown => {
    const preferred = localized[`${base}_${locale}`]
    if (typeof preferred === 'string' && preferred) return preferred
    const english = localized[`${base}_en`]
    if (typeof english === 'string' && english) return english
    const french = localized[`${base}_fr`]
    if (typeof french === 'string' && french) return french
    return localized[base]
  }

  for (const base of ['question', 'outcome', 'activity', 'field', 'group']) {
    if (`${base}_en` in localized || `${base}_fr` in localized) localized[base] = resolve(base)
  }

  return localized
}

const buildIssueParams = (issue: z.ZodIssue): Record<string, unknown> => {
  const min = 'minimum' in issue ? issue.minimum : undefined
  const max = 'maximum' in issue ? issue.maximum : undefined
  const params = 'params' in issue && issue.params && typeof issue.params === 'object'
    && !Array.isArray(issue.params)
    ? issue.params
    : {}

  return {
    ...issue,
    ...params,
    min,
    max
  }
}

export const resolveZodIssuePresentation = (
  message: string,
  issue: z.ZodIssue,
  translate: ZodTranslateFn
): { message: string; translation: ApiErrorTranslation } => {
  const params = buildIssueParams(issue)
  let key = 'validation.invalid_input'
  if (message.startsWith('validation.') && translate(message, params) !== message) {
    key = message
  } else if (issue.code === 'invalid_value') {
    key = 'validation.invalid_selection'
  } else if (issue.code === 'too_big' && issue.origin === 'string') {
    key = 'validation.string_too_long'
  } else if (issue.code === 'too_big' && issue.origin === 'array') {
    key = 'validation.array_too_long'
  }

  const interpolation = 'params' in issue && issue.params ? issue.params : {}
  const safeParams = Object.fromEntries(Object.entries({
    ...interpolation,
    min: params.min,
    max: params.max
  }).flatMap(([name, value]): [string, string | number | boolean | null][] => {
    if (typeof value === 'bigint') return [[name, value.toString()]]
    if (value === null || typeof value === 'string' || typeof value === 'boolean'
      || (typeof value === 'number' && Number.isFinite(value))) return [[name, value]]
    return []
  }))
  const translation = ApiErrorTranslationSchema.parse({ key, params: safeParams })
  return { message: translate(key, params), translation }
}

export const translateZodIssueMessage = (
  message: string,
  issue: z.ZodIssue,
  translate: ZodTranslateFn
): string => resolveZodIssuePresentation(message, issue, translate).message

export const formatZodIssues = (issues: z.ZodIssue[], translate: ZodTranslateFn): ZodIssueDetail[] => {
  return issues.map(issue => ({
    path: issue.path.join('.'),
    message: translateZodIssueMessage(issue.message, issue, translate),
    code: issue.code
  }))
}
