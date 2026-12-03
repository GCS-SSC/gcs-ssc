import type { BilingualColumnConfig, TableColumnInput } from '../composables/useTableColumns'
import type { AdminCommonGenericItem } from '../../shared/types/admin-common-ui'

const NAME_EN_SUFFIX = '_name_en'
const NAME_FR_SUFFIX = '_name_fr'

const toFrenchNameKey = (key: string): string | null => {
  if (!key.endsWith(NAME_EN_SUFFIX)) {
    return null
  }

  return `${key.slice(0, -NAME_EN_SUFFIX.length)}${NAME_FR_SUFFIX}`
}

const toEnglishNameKey = (key: string): string | null => {
  if (!key.endsWith(NAME_FR_SUFFIX)) {
    return null
  }

  return `${key.slice(0, -NAME_FR_SUFFIX.length)}${NAME_EN_SUFFIX}`
}

export const buildAdminCommonColumns = (
  columnKeys: string[],
  availableFieldKeys: string[]
): {
  columns: TableColumnInput<AdminCommonGenericItem>[]
  bilingualColumns: BilingualColumnConfig<AdminCommonGenericItem>[]
} => {
  const fieldKeySet = new Set(availableFieldKeys)
  const columnKeySet = new Set(columnKeys)
  const dynamicColumns: TableColumnInput<AdminCommonGenericItem>[] = []
  const bilingualColumns: BilingualColumnConfig<AdminCommonGenericItem>[] = []

  for (const key of columnKeys) {
    const englishNameKey = toEnglishNameKey(key)
    if (englishNameKey && columnKeySet.has(englishNameKey)) {
      continue
    }

    const frenchNameKey = toFrenchNameKey(key)
    const hasFrenchPair = !!frenchNameKey && fieldKeySet.has(frenchNameKey)

    if (hasFrenchPair) {
      const bilingualColumnId = `${frenchNameKey.slice(0, -NAME_FR_SUFFIX.length)}_name`
      dynamicColumns.push({
        id: bilingualColumnId,
        accessorKey: key,
        headerKey: 'common.name'
      })
      bilingualColumns.push({
        id: bilingualColumnId,
        accessorKey: {
          en: key,
          fr: frenchNameKey
        }
      })
      continue
    }

    dynamicColumns.push({
      id: key,
      accessorKey: key,
      headerKey: `admin_common.fields.${key}`
    })
  }

  return {
    columns: [
      { id: 'id', accessorKey: 'id', headerKey: 'common.id' },
      ...dynamicColumns,
      { id: '_deleted', accessorKey: '_deleted', headerKey: 'admin_common.fields._deleted' },
      { id: 'actions', headerKey: 'common.actions' }
    ],
    bilingualColumns
  }
}
