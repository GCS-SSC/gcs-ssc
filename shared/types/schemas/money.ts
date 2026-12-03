import { z } from 'zod'
import {
  isCanonicalMoney,
  isPersistableMoney,
  parseDecimalText,
  parseMoney,
  type DecimalText,
  type Money
} from '../../utils/money'

export const MoneySchema = z.custom<Money>(isCanonicalMoney, {
  error: issue => issue.input === undefined || issue.input === null ? 'validation.required' : 'validation.invalid_number'
}).transform(value => parseMoney(value)).refine(isPersistableMoney, { error: 'validation.invalid_number' }).meta({ formRequired: true })

export const CanonicalMoneySchema = z.custom<Money>(isCanonicalMoney, {
  error: 'validation.invalid_number'
}).transform(value => parseMoney(value)).meta({ formRequired: true })

export const PositiveMoneySchema = MoneySchema.refine(
  value => value.amount !== '0' && !value.amount.startsWith('-'),
  { error: 'validation.invalid_number' }
)

export const NonNegativeMoneySchema = MoneySchema.refine(
  value => !value.amount.startsWith('-'),
  { error: 'validation.invalid_number' }
)

export const OptionalMoneySchema = z.preprocess(
  value => value === null ? undefined : value,
  MoneySchema.optional()
).meta({ formRequired: false })

export const NonNegativeDecimalAmountSchema = z.string({ error: 'validation.required' })
  .min(1, { error: 'validation.required' })
  .max(128, { error: 'validation.invalid_number' })
  .transform((value, ctx): DecimalText => {
    try {
      const decimal = parseDecimalText(value)
      if (decimal.startsWith('-')) throw new TypeError('A nonnegative decimal is required.')
      return decimal
    } catch {
      ctx.addIssue({ code: 'custom', message: 'validation.invalid_number' })
      return z.NEVER
    }
  }).meta({ formRequired: true })

export const validateMoneyCurrency = (
  value: Money | undefined,
  currency: string | undefined,
  context: z.RefinementCtx,
  path: (string | number)[]
): void => {
  if (value !== undefined && currency !== undefined && value.currency !== currency.toUpperCase()) {
    context.addIssue({ code: 'custom', message: 'validation.invalid_selection', path })
  }
}
