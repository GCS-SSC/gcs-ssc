import { isCanonicalMoney } from './money'

type ClaimLineIdentity = {
  sourceLineId?: unknown
  budgetLineItemId?: unknown
  submittedCostCategory?: unknown
  submittedCostSubsection?: unknown
  submittedLineItem?: unknown
  description?: unknown
  amount?: unknown
}

const sourceId = (line: ClaimLineIdentity) => typeof line.sourceLineId === 'string' ? line.sourceLineId : undefined

const identity = (line: ClaimLineIdentity) => JSON.stringify([
  line.budgetLineItemId ?? null,
  line.submittedCostCategory ?? null,
  line.submittedCostSubsection ?? null,
  line.submittedLineItem ?? null,
  typeof line.description === 'string' ? line.description.trim() : null
])

const withAmount = (line: ClaimLineIdentity) => isCanonicalMoney(line.amount)
  ? JSON.stringify([identity(line), line.amount.currency, line.amount.amount])
  : undefined

const uniqueIndices = (lines: readonly ClaimLineIdentity[], key: (line: ClaimLineIdentity) => string | undefined) => {
  const indices = new Map<string, number | null>()
  for (const [index, line] of lines.entries()) {
    const id = key(line)
    if (id !== undefined) indices.set(id, indices.has(id) ? null : index)
  }
  return indices
}

export const matchClaimSubmissionLines = (
  before: readonly ClaimLineIdentity[],
  after: readonly ClaimLineIdentity[],
  purpose: 'revision' | 'snapshot' | 'history'
) => {
  const matches = new Map<number, number>()
  const matchedOld = new Set<number>()
  const keys = [sourceId, identity, ...(purpose === 'history' ? [withAmount] : [])]
  for (const key of keys) {
    const oldIndices = uniqueIndices(before, key)
    const newIndices = uniqueIndices(after, key)
    for (const [id, newIndex] of newIndices) {
      const oldIndex = oldIndices.get(id)
      if (newIndex == null || oldIndex == null || matches.has(newIndex) || matchedOld.has(oldIndex)) continue
      const oldLine = before[oldIndex]
      const newLine = after[newIndex]
      if (!oldLine || !newLine) continue
      if (key !== sourceId && (sourceId(oldLine) !== undefined
        || (purpose === 'snapshot' && sourceId(newLine) !== undefined))) continue
      matches.set(newIndex, oldIndex)
      matchedOld.add(oldIndex)
    }
  }
  return matches
}
