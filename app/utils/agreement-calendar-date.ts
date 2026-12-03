export const agreementCalendarDate = (value: string | Date | null | undefined): string | Date | null | undefined => {
  if (typeof value !== 'string') return value
  const match = /^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec(value)
  return match?.[1] ?? value
}
