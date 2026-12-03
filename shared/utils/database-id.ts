export const MAX_POSTGRES_BIGINT_TEXT = '9223372036854775807'

export const MIN_POSTGRES_BIGINT_ABSOLUTE_TEXT = '9223372036854775808'

const isWithinDecimalTextBound = (value: string, bound: string): boolean =>
  value.length < bound.length || (value.length === bound.length && value <= bound)

export const isPositivePostgresBigintText = (value: string): boolean =>
  /^[1-9]\d*$/.test(value)
  && isWithinDecimalTextBound(value, MAX_POSTGRES_BIGINT_TEXT)

export const isCanonicalPostgresBigintText = (value: string): boolean => {
  if (value === '0') return true
  if (/^[1-9]\d*$/.test(value)) return isWithinDecimalTextBound(value, MAX_POSTGRES_BIGINT_TEXT)
  if (!/^-[1-9]\d*$/.test(value)) return false

  return isWithinDecimalTextBound(value.slice(1), MIN_POSTGRES_BIGINT_ABSOLUTE_TEXT)
}

export const isCanonicalNonNegativePostgresBigintText = (value: string): boolean =>
  value === '0' || isPositivePostgresBigintText(value)
