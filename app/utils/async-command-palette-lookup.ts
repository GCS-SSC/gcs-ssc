type LookupItem = Record<string, unknown>

interface BuildAsyncLookupItemsOptions {
  valueKey: string
  labelEnKey: string
  labelFrKey: string
  descriptionEnKey?: string
  descriptionFrKey?: string
  locale: string
  icon: string
  onSelect: (item: LookupItem) => Promise<void> | void
}

const getLocalizedLookupValue = (
  item: LookupItem,
  locale: string,
  enKey: string,
  frKey: string
): string => {
  const preferredKey = locale === 'fr' ? frKey : enKey
  const alternateKey = locale === 'fr' ? enKey : frKey
  const preferred = String(item[preferredKey] ?? '').trim()
  return preferred || String(item[alternateKey] ?? '').trim()
}

export const buildAsyncCommandPaletteLookupItems = (
  items: LookupItem[],
  options: BuildAsyncLookupItemsOptions
) => items.map(item => {
  return {
    id: String(item[options.valueKey] ?? ''),
    label: getLocalizedLookupValue(item, options.locale, options.labelEnKey, options.labelFrKey),
    description: options.descriptionEnKey && options.descriptionFrKey
      ? getLocalizedLookupValue(item, options.locale, options.descriptionEnKey, options.descriptionFrKey)
      : undefined,
    icon: options.icon,
    onSelect: async () => await options.onSelect(item)
  }
})
