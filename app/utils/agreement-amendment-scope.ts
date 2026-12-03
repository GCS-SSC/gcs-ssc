export const hasRequiredAmendmentSubtypeSelections = (
  requiredTypeIds: readonly string[],
  selectedSubtypeIds: readonly string[],
  subtypeIdsByType: Readonly<Record<string, readonly string[]>>
) => {
  const selectedSubtypeIdSet = new Set(selectedSubtypeIds)
  return requiredTypeIds.every(typeId =>
    (subtypeIdsByType[typeId] ?? []).some(subtypeId => selectedSubtypeIdSet.has(subtypeId))
  )
}

export interface AmendmentScopeType {
  id: string
  egcs_tp_amended: string
}

export const resolveSelectedAmendmentScopeTypes = async (
  selectedIds: readonly string[],
  knownTypes: readonly AmendmentScopeType[],
  fetchPage: (page: number) => Promise<{ items: AmendmentScopeType[], total: number, limit: number }>
): Promise<AmendmentScopeType[]> => {
  const typesById = new Map(knownTypes.map(type => [String(type.id), type]))
  let page = 1
  while (selectedIds.some(id => !typesById.has(id))) {
    const response = await fetchPage(page)
    for (const type of response.items) typesById.set(String(type.id), type)
    if (response.items.length === 0 || page * response.limit >= response.total) break
    page += 1
  }
  return selectedIds.flatMap(id => {
    const type = typesById.get(id)
    return type ? [type] : []
  })
}
