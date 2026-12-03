import { computed } from 'vue'
import type { ComputedRef } from 'vue'

type DateHelperOptions = {
  formatterOptions?: Intl.DateTimeFormatOptions
  fallback?: string
}

export const useDateHelpers = (options: DateHelperOptions = {}) => {
  const { locale } = useI18n()

  const formatterOptions: Intl.DateTimeFormatOptions = options.formatterOptions ?? { dateStyle: 'medium' }
  const fallback = options.fallback ?? '-'

  const dateFormatter: ComputedRef<Intl.DateTimeFormat> = computed(() => new Intl.DateTimeFormat(locale.value, formatterOptions))

  const padNumber = (value: number): string => value.toString().padStart(2, '0')

  const parseDateInput: (value: string) => Date | null = (value) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
    if (!match) return null

    const year = Number(match[1])
    const month = Number(match[2])
    const day = Number(match[3])
    const date = new Date(year, month - 1, day, 12, 0, 0, 0)

    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
      return null
    }

    return date
  }

  const normalizeDate: (value: string | Date | null | undefined) => Date | null = (value) => {
    if (!value) return null
    if (value instanceof Date) return value
    const dateOnlyMatch = /^(\d{4}-\d{2}-\d{2})(?:T00:00:00(?:\.\d{3})?Z)?$/.exec(value)
    if (dateOnlyMatch?.[1]) {
      return parseDateInput(dateOnlyMatch[1])
    }
    return new Date(value)
  }

  const toLocalDateInput = (date: Date): string =>
    `${date.getFullYear()}-${padNumber(date.getMonth() + 1)}-${padNumber(date.getDate())}`

  const formatDate: (value: string | Date | null | undefined) => string = (value) => {
    const date = normalizeDate(value)
    if (!date) return fallback
    if (Number.isNaN(date.getTime())) return fallback
    return dateFormatter.value.format(date)
  }

  const toDateInput: (value: string | Date | null | undefined) => string = (value) => {
    const date = normalizeDate(value)
    if (!date) return ''
    if (Number.isNaN(date.getTime())) return ''
    return toLocalDateInput(date)
  }

  const toDateTimeLocalInput: (value: string | Date | null | undefined) => string = (value) => {
    const date = normalizeDate(value)
    if (!date) return ''
    if (Number.isNaN(date.getTime())) return ''

    return `${toLocalDateInput(date)}T${padNumber(date.getHours())}:${padNumber(date.getMinutes())}`
  }

  return {
    formatDate,
    parseDateInput,
    toDateInput,
    toDateTimeLocalInput
  }
}
