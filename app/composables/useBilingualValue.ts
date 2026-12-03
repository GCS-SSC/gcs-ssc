type BilingualRecord = object

export const useBilingualValue = () => {
  const { locale, t } = useI18n()

  const getBilingualValue: (item: BilingualRecord | null | undefined, keyBase: string, fallback?: string) => string = (
    item,
    keyBase,
    fallback = t('common.loading')
  ) => {
    if (!item) return fallback
    const record = item as Record<string, unknown>
    const localeKey = `${keyBase}_${locale.value}`
    const enKey = `${keyBase}_en`
    const frKey = `${keyBase}_fr`
    const localeValue = record[localeKey]
    if (typeof localeValue === 'string' && localeValue.trim()) return localeValue.trim()
    const enValue = record[enKey]
    if (typeof enValue === 'string' && enValue.trim()) return enValue.trim()
    const frValue = record[frKey]
    if (typeof frValue === 'string' && frValue.trim()) return frValue.trim()
    return fallback
  }

  return { getBilingualValue }
}
