const activeRenders = new Map<string, number>()
const MAX_ACTIVE_RENDERS_PER_PRINCIPAL = 2

export const acquireDocumentRenderSlot = (agencyId: string, userId: string): (() => void) | null => {
  const key = `${agencyId}:${userId}`
  const active = activeRenders.get(key) ?? 0
  if (active >= MAX_ACTIVE_RENDERS_PER_PRINCIPAL) return null
  activeRenders.set(key, active + 1)
  let released = false
  return () => {
    if (released) return
    released = true
    const remaining = (activeRenders.get(key) ?? 1) - 1
    if (remaining > 0) activeRenders.set(key, remaining)
    else activeRenders.delete(key)
  }
}
