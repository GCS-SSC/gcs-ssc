import { formatMoneyText, parseMoney, type Money } from '~~/shared/utils/money'

export const formatAccountReceivableAmount = (value: Money | null | undefined, locale: string): string | null => {
  if (value === null || value === undefined) return null
  try {
    return formatMoneyText(parseMoney(value), locale)
  } catch {
    return null
  }
}

export const accountReceivableReference = (record: { id: string }): string => record.id
