export const canonicalizeAuthorizationLockIds = (
  ids: readonly string[]
): string[] => [...new Set(ids)].sort((left, right) => {
  const numericOrder = left.localeCompare(right, 'en', { numeric: true })
  if (numericOrder !== 0) return numericOrder

  return left < right ? -1 : left > right ? 1 : 0
})
