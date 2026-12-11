import type { H3Event } from 'h3'
import type { Transaction } from 'kysely'
import type { Database } from '~~/shared/types/database'
import type { AuthContext } from '~~/server/auth/authorize'
import { requireAuthContext, requireFreshAuthContext, requireFreshReadAuthContext } from '~~/server/auth/authorize'

export const executeFreshReadSnapshot = async <T>(
  event: H3Event,
  callback: (trx: Transaction<Database>, freshAuthContext?: AuthContext) => Promise<T>,
  options: { authorization?: 'locked' | 'snapshot' } = {}
): Promise<T> => {
  const database = event.context.$db
  if (typeof database.transaction !== 'function' || database.isTransaction) {
    return await callback(database as unknown as Transaction<Database>)
  }
  await requireAuthContext(event)
  const transaction = database.transaction()
  const transactionBuilder = typeof transaction.setIsolationLevel === 'function'
    ? transaction.setIsolationLevel('repeatable read')
    : transaction
  return await transactionBuilder.execute(async trx => {
    const freshAuthContext = options.authorization === 'snapshot'
      ? await requireFreshReadAuthContext(event, trx)
      : await requireFreshAuthContext(event, trx)
    const requestAuthContext = event.context.$authContext
    event.context.$db = trx
    event.context.$authContext = freshAuthContext
    try {
      return await callback(trx, freshAuthContext)
    } finally {
      event.context.$db = database
      event.context.$authContext = requestAuthContext
    }
  })
}
