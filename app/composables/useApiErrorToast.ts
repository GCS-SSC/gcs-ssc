import { h } from 'vue'
import { ApiErrorTranslationSchema, readApiError, type ApiErrorTranslation } from '@gcs-ssc-portal-portail/api-errors'
import { localizeBilingualIssueParams } from '~~/shared/utils/zod-i18n'

export const resolveApiErrorDescription = (error: unknown, fallback: string): string => {
  if (!error || typeof error !== 'object') {
    return fallback
  }

  const err = error as Record<string, unknown>
  if (!err.data || typeof err.data !== 'object') {
    return typeof err.message === 'string' ? err.message : fallback
  }

  const data = err.data as Record<string, unknown>
  const nestedData = data.data && typeof data.data === 'object'
    ? data.data as Record<string, unknown>
    : {}
  const directMessage = typeof data.message === 'string' ? data.message : undefined
  const nestedMessage = readApiError(error).data?.message ?? (typeof nestedData.message === 'string' ? nestedData.message : undefined)

  return directMessage || nestedMessage || (typeof err.message === 'string' ? err.message : fallback)
}

export const resolveApiErrorDetails = (error: unknown, translate?: (metadata: ApiErrorTranslation, fallback: string) => string): string[] => {
  if (!error || typeof error !== 'object') return []

  const err = error as Record<string, unknown>
  if (!err.data || typeof err.data !== 'object') return []

  const data = err.data as Record<string, unknown>
  const nestedData = data.data && typeof data.data === 'object'
    ? data.data as Record<string, unknown>
    : data
  const details = readApiError(error).data?.details ?? nestedData.details
  if (!Array.isArray(details)) return []

  return details.flatMap((detail) => {
    if (!detail || typeof detail !== 'object') return []
    const message = (detail as Record<string, unknown>).message
    if (typeof message !== 'string' || message.trim().length === 0) return []
    const metadata = ApiErrorTranslationSchema.safeParse('translation' in detail ? detail.translation : undefined)
    return [metadata.success && translate ? translate(metadata.data, message) : message]
  })
}

export const useApiErrorToast = (titleKey = 'common.error') => {
  const { locale, t, te } = useI18n({ useScope: 'global' })
  const toast = useLocalizedToast()

  const showError: (error: unknown) => void = (error) => {
    const description = resolveApiErrorDescription(error, '')
    const payload = error && typeof error === 'object' && 'data' in error ? error.data : undefined
    const data = payload && typeof payload === 'object' && 'data' in payload ? payload.data : payload
    const metadata = ApiErrorTranslationSchema.safeParse(
      data && typeof data === 'object' && 'translation' in data ? data.translation : undefined
    )
    const renderedDescription = resolveApiErrorDetails(error).length > 0
      ? () => h('div', { class: 'space-y-1' }, resolveDetails(error).map(message => h('p', message)))
      : metadata.success && te(metadata.data.key)
        ? () => h('span', t(metadata.data.key, localizeBilingualIssueParams(metadata.data.params ?? {}, locale.value === 'fr' ? 'fr' : 'en')))
        : description || toast.localized('common.unknown_error')
    toast.add({ title: toast.localized(titleKey), description: renderedDescription, color: 'error' })
  }

  const resolveDetails = (error: unknown): string[] => resolveApiErrorDetails(error, (metadata, fallback) => te(metadata.key)
    ? t(metadata.key, localizeBilingualIssueParams(metadata.params ?? {}, locale.value === 'fr' ? 'fr' : 'en'))
    : fallback)

  return { showError, resolveDetails }
}
