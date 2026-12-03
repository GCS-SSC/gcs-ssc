import { expressionBuilder, type Expression, type ExpressionWrapper } from 'kysely'
import {
  isPersistableMoney,
  moneyFromMinorUnits,
  type MinorUnits,
  type Money
} from '~~/shared/utils/money'

const expressions = expressionBuilder<never>()

export const databaseMoneyText = (expression: Expression<unknown>): ExpressionWrapper<never, never, string> =>
  expressions.cast<string>(expression, 'text')

export const databaseMoneyValue = (value: Money): ExpressionWrapper<never, never, MinorUnits> => {
  if (!isPersistableMoney(value)) {
    throw new RangeError('Money exceeds the persisted amount range.')
  }
  return expressions.cast<MinorUnits>(expressions.val(value.amount), 'numeric')
}

export const parseDatabaseMoney = (value: unknown, currency: string): Money => {
  if (typeof value !== 'string') {
    throw new TypeError('Database money must be selected as text.')
  }
  return moneyFromMinorUnits(value, currency)
}
