import { useId } from 'vue'

type GroupedDisclosureRow = {
  id: string
  subRows?: GroupedDisclosureRow[]
  getParentRow?: () => GroupedDisclosureRow | undefined
}

const encodeIdPart = (value: string) => Array.from(value)
  .map(character => character.codePointAt(0)?.toString(16) ?? '')
  .join('-')

export const useGroupedDisclosureIds = () => {
  const instanceId = encodeIdPart(useId())
  const getGroupedDisclosureControlsId = (rowId: string) => (
    `grouped-disclosure-${instanceId}-${encodeIdPart(rowId)}`
  )
  const getGroupedDisclosureContentId = (row: GroupedDisclosureRow) => {
    const parentRow = row.getParentRow?.()
    if (!parentRow || parentRow.subRows?.[0]?.id !== row.id) return undefined

    return getGroupedDisclosureControlsId(parentRow.id)
  }

  return {
    getGroupedDisclosureControlsId,
    getGroupedDisclosureContentId
  }
}
