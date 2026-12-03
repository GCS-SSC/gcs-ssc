import { sql, type Kysely, type Transaction } from 'kysely'
import type { Database } from '~~/shared/types/database'

export const listEnabledSystemExtensionKeys = async (db: Kysely<Database>): Promise<Set<string>> => {
  const rows = await db.selectFrom('extensions.system_enablement')
    .select('extension_key')
    .where('enabled', '=', true)
    .execute()
  return new Set(rows.map(row => row.extension_key))
}

export const lockSystemExtension = async (
  db: Transaction<Database>,
  extensionKey: string,
  mode: 'shared' | 'exclusive'
): Promise<void> => {
  const key = `gcs-extension-lifecycle:${extensionKey}:system`
  const lock = mode === 'shared' ? sql`pg_advisory_xact_lock_shared` : sql`pg_advisory_xact_lock`
  await sql`select ${lock}(hashtextextended(${key}, 0))`.execute(db)
}
