import { parseMoney } from '~~/shared/utils/money'
import type { Money, MoneyInput } from '~~/shared/utils/money'

export const parseOptionalMoneyInput = (value: MoneyInput): Money | null =>
  value === undefined || value === null ? null : parseMoney(value)
