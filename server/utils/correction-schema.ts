import { sql, type Kysely } from 'kysely'
import type { Database } from '~~/shared/types/database'

export const hasAccountingTable = async (
  db: Kysely<Database>, table: 'Funding_Case_Agreement_Correction' | 'Funding_Case_Agreement_Journal_Voucher'
): Promise<boolean> => {
  const result = await sql<{ installed: boolean }>`SELECT to_regclass(${`public."${table}"`}) IS NOT NULL AS installed`.execute(db)
  return result.rows[0]?.installed === true
}

export const hasCorrectionSchema = async (db: Kysely<Database>): Promise<boolean> =>
  await hasAccountingTable(db, 'Funding_Case_Agreement_Correction')
