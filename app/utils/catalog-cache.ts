import type { CatalogCacheChange, CatalogCacheClient } from './catalog-cache-client'

let client: CatalogCacheClient | null = null
const listeners = new Set<(change: CatalogCacheChange) => void>()
let unsubscribe: (() => void) | undefined

export const setCatalogCacheClient = (next: CatalogCacheClient | null): void => {
  unsubscribe?.()
  client = next
  unsubscribe = next?.subscribe(change => {
    for (const listener of [...listeners]) listener(change)
  })
}

export const getCatalogCacheClient = (): CatalogCacheClient | null => client

export const subscribeCatalogCache = (listener: (change: CatalogCacheChange) => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
