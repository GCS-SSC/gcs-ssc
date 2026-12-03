import { sql } from 'kysely'
import type { Kysely, Transaction } from 'kysely'
import type { Database } from '~~/shared/types/database'

type DbLike = Kysely<Database> | Transaction<Database>

export const withAppUserDbSession = async <T>(
  db: Kysely<Database>,
  userId: string,
  callback: (trx: Transaction<Database>) => Promise<T>
): Promise<T> => {
  return await db.transaction().execute(async trx => {
    await sql`SELECT set_config('app.current_user_id', ${userId}, true)`.execute(trx)
    return await callback(trx)
  })
}

export const setAppUserDbSession = async (db: DbLike, userId: string): Promise<void> => {
  const isRootKysely = typeof (db as Kysely<Database>).transaction === 'function'
  const isLocal = !isRootKysely
  await sql`SELECT set_config('app.current_user_id', ${userId}, ${isLocal})`.execute(db)
}
