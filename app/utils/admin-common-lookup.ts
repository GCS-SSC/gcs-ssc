export interface AdminCommonLookupLabelOptions {
  valueKey: string
  labelEnKey: string
  labelFrKey: string
  locale: string
  showValueInLabel?: boolean
}

export interface AdminCommonLookupOption {
  value: string
  label: string
  raw: Record<string, unknown>
}

export const resolveLookupLabel = (
  item: Record<string, unknown>,
  options: AdminCommonLookupLabelOptions
): string => {
  const localizedKey = options.locale === 'fr' ? options.labelFrKey : options.labelEnKey
  const alternateKey = options.locale === 'fr' ? options.labelEnKey : options.labelFrKey
  const localizedLabel = String(item[localizedKey] ?? '')
  return localizedLabel.trim() ? localizedLabel : String(item[alternateKey] ?? '')
}

export const toAdminLookupOption = (
  item: Record<string, unknown>,
  options: AdminCommonLookupLabelOptions
): AdminCommonLookupOption => {
  const value = String(item[options.valueKey] ?? '')
  const label = resolveLookupLabel(item, options).trim()
  const formattedLabel = options.showValueInLabel === false
    ? label || value
    : label.length > 0 && label !== value ? `${value}: ${label}` : value

  return {
    value,
    label: formattedLabel,
    raw: item
  }
}
