import type { Migration } from 'kysely'

export const up: Migration['up'] = async db => (await import('./migrations/9999_seed' as string)).up(db)
