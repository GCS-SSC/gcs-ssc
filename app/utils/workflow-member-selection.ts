export type WorkflowNestedMemberSelection = {
  kind: 'review_set' | 'recommendation_set' | 'data_collection'
  referenceId: string
}

export const applyCurrentWorkflowMemberSelection = async <T>(
  requested: WorkflowNestedMemberSelection,
  load: () => Promise<T>,
  getCurrent: () => WorkflowNestedMemberSelection | null,
  apply: (value: T) => void
): Promise<boolean> => {
  let value: T
  try {
    value = await load()
  } catch (error) {
    const current = getCurrent()
    if (!current || current.kind !== requested.kind || current.referenceId !== requested.referenceId) return false
    throw error
  }
  const current = getCurrent()
  if (!current || current.kind !== requested.kind || current.referenceId !== requested.referenceId) return false
  apply(value)
  return true
}
