import { compareMoney, isCanonicalMoney, zeroMoney } from '~~/shared/utils/money'

export const hasPaymentOffset = (value: unknown): boolean => isCanonicalMoney(value)
  && compareMoney(value, zeroMoney(value.currency)) > 0
