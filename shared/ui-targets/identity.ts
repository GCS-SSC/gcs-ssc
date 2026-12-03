export const normalizeUiFieldName = (name: string): string => name
  .replace(/\[(\d+)\]/g, '.$1')
  .split('.')
  .filter(part => part.length > 0 && !/^\d+$/.test(part))
  .join('.')

export const resolveUiFieldTargetKey = ({ scope, name, explicitTarget }: {
  scope?: string
  name?: string | number
  explicitTarget?: string
}): string | null => explicitTarget?.trim()
  || (scope && name !== undefined && normalizeUiFieldName(String(name))
    ? `${scope}.${normalizeUiFieldName(String(name))}`
    : null)
