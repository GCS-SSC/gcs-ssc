export const normalizeTextKey = (value: string): string => {
  return value.trim().toLowerCase()
}

export const hasDuplicateByKey = <T>(items: T[], getKey: (item: T) => string): boolean => {
  const seen = new Set<string>()
  for (const item of items) {
    const key = getKey(item)
    if (seen.has(key)) return true
    seen.add(key)
  }
  return false
}
