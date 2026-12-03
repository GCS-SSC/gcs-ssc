import { computed, toValue } from 'vue'
import type { ComputedRef, MaybeRefOrGetter } from 'vue'
import type { TableColumn } from '@nuxt/ui'

export type LocaleAccessorKey = {
  en: string
  fr: string
}

export type TableColumnInput<T> = TableColumn<T> & {
  headerKey?: string
  accessorKey?: string
}

export type BilingualColumnConfig<T> = {
  id: string
  accessorKey: {
    en: Extract<keyof T, string> | string
    fr: Extract<keyof T, string> | string
  }
  headerKey?: string
  header?: string
}

const resolveAccessorKey = <T>(accessorKey: BilingualColumnConfig<T>['accessorKey'], locale: string): string => {
  return locale === 'fr' ? accessorKey.fr : accessorKey.en
}

export const useTableColumns = <T>(
  columns: MaybeRefOrGetter<TableColumnInput<T>[]>,
  bilingualColumns?: MaybeRefOrGetter<BilingualColumnConfig<T>[] | undefined>
): ComputedRef<TableColumn<T>[]> => {
  const { t, locale } = useI18n()

  return computed(() => {
    const bilingualMap = new Map<string, BilingualColumnConfig<T>>()
    toValue(bilingualColumns)?.forEach(config => {
      bilingualMap.set(config.id, config)
    })

    return toValue(columns).map(column => {
      const bilingual = column.id ? bilingualMap.get(String(column.id)) : undefined
      const { headerKey, accessorKey: baseAccessorKey, ...rest } = column as TableColumnInput<T>
      const resolvedHeaderKey = headerKey ?? bilingual?.headerKey
      const header = column.header ?? (resolvedHeaderKey ? t(resolvedHeaderKey) : bilingual?.header)
      const accessorKey = bilingual ? resolveAccessorKey(bilingual.accessorKey, locale.value) : baseAccessorKey

      const resolvedColumn = {
        ...rest,
        header
      } as TableColumnInput<T>

      if (accessorKey) {
        (resolvedColumn as TableColumnInput<T>).accessorKey = accessorKey
      }

      return resolvedColumn as TableColumn<T>
    })
  })
}
