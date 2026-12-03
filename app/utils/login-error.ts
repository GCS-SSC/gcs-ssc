export const resolveLoginError = (error: unknown, fallback: string): string => {
  if (!error || typeof error !== 'object') return fallback
  const payload = error as Record<string, unknown>
  if (payload.code === 'HEALTH_UNAVAILABLE' && typeof payload.message === 'string') return payload.message
  if (payload.data && typeof payload.data === 'object') return resolveLoginError(payload.data, fallback)
  return fallback
}
