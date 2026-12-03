const MAX_SAFE_DECIMAL_UNITS = BigInt(Number.MAX_SAFE_INTEGER)

export const parseSafeDecimal = (value: string): number => {
  const normalized = value.trim()
  const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(normalized)
  if (!match) {
    throw new TypeError(`Invalid database numeric value: ${value}`)
  }

  const significantFraction = (match[3] ?? '').replace(/0+$/, '')
  const units = BigInt(`${match[2]}${significantFraction}`)
  if (units > MAX_SAFE_DECIMAL_UNITS) {
    throw new RangeError('Database numeric value exceeds JavaScript safe decimal precision.')
  }

  const parsed = Number(normalized)
  if (!Number.isFinite(parsed)) {
    throw new RangeError('Database numeric value is not finite.')
  }
  return parsed
}

export const isRepresentableByNumeric = (value: number, precision: number, scale: number): boolean => {
  if (
    !Number.isFinite(value)
    || !Number.isInteger(precision)
    || !Number.isInteger(scale)
    || precision <= 0
    || scale < 0
    || scale > precision
  ) {
    return false
  }

  const scaleFactor = 10 ** scale
  const scaledValue = value * scaleFactor
  const roundedUnits = Math.round(scaledValue)
  if (!Number.isSafeInteger(roundedUnits)) return false

  const floatingPointTolerance = Number.EPSILON * Math.max(1, Math.abs(scaledValue)) * 4
  if (Math.abs(scaledValue - roundedUnits) > floatingPointTolerance) return false

  const maxUnits = BigInt('9'.repeat(precision))
  return BigInt(Math.abs(roundedUnits)) <= maxUnits
}
