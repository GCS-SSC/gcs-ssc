import type { Kysely, Transaction } from 'kysely'
import type { Database } from '~~/shared/types/database'

type Executor = Kysely<Database> | Transaction<Database>

export const isAmendmentTypeInUse = async (db: Executor, id: string): Promise<boolean> => Boolean(
  await db.selectFrom('Funding_Case_Agreement_Amendment_Type').select('id')
    .where('egcs_fc_amendmenttype', '=', id).executeTakeFirst()
)

export const isAmendmentSubtypeInUse = async (db: Executor, id: string): Promise<boolean> => Boolean(
  await db.selectFrom('Funding_Case_Agreement_Amendment_Subtype').select('id')
    .where('egcs_fc_amendmentsubtype', '=', id).executeTakeFirst()
)
