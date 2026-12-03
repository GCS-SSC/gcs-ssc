export const resolveAuthReturnTarget = (
  value: unknown,
  fallback: string,
  loginPaths: readonly string[]
): string => {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return fallback

  try {
    const parsed = new URL(value, 'http://gcs-ssc.local')
    if (parsed.origin !== 'http://gcs-ssc.local') return fallback
    if (loginPaths.includes(parsed.pathname)) return fallback
    return `${parsed.pathname}${parsed.search}${parsed.hash}`
  } catch {
    return fallback
  }
}
