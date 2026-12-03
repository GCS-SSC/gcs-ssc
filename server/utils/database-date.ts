import { sql, type RawBuilder } from 'kysely'

export const dateOnlySql = (value: Date): RawBuilder<Date> => {
  const year = value.getUTCFullYear()
  const calendarYear = String(year > 0 ? year : 1 - year).padStart(4, '0')
  const month = String(value.getUTCMonth() + 1).padStart(2, '0')
  const day = String(value.getUTCDate()).padStart(2, '0')
  const calendar = `${calendarYear}-${month}-${day}${year > 0 ? '' : ' BC'}`
  return sql<Date>`${calendar}::date`
}
