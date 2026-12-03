import { compareMoney, formatMoneyText, majorMoneyText, parseCurrencyMoney, type Money } from '~~/shared/utils/money'

export const moneyMatchesSearch = (value: Money, search: string, locale: string): boolean => {
  const normalize = (text: string) => text.normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleLowerCase(locale)
  const query = normalize(search)
  if (normalize(majorMoneyText(value)).includes(query)) return true
  if (!/^-?\d+$/.test(query)) {
    const display = normalize(formatMoneyText(value, locale))
    if (display.includes(query)) return true
    const group = new Intl.NumberFormat(locale).formatToParts(1000).find(part => part.type === 'group')?.value
    if (group) {
      const separator = group.normalize('NFKC').replace(/\s+/g, ' ')
      if (display.split(separator).join('').includes(query.split(separator).join(''))) return true
    }
  }
  try {
    return compareMoney(value, parseCurrencyMoney(search, value.currency)) === 0
  } catch {
    return false
  }
}
