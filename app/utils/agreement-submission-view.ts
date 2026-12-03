import { AgreementCustomFieldValuesSchema, type AgreementCustomFieldPatch, type ClaimCustomFieldSnapshot } from '~~/shared/types/schemas/agreement-custom-fields'
import { sameCustomFieldAnswer } from '~~/shared/utils/agreement-custom-field-answers'
import type { AgreementSubmissionTarget } from '~~/shared/types/agreement-submission'
import type { ClaimSubmissionReferenceSnapshot } from '~~/shared/types/agreement-submission-database'
import { PositivePostgresBigintIdSchema } from '~~/shared/types/schemas/common'
import { matchClaimSubmissionLines } from '~~/shared/utils/agreement-submission-claim-lines'
import { formatMoneyText, isCanonicalMoney } from '~~/shared/utils/money'

export type SubmissionObject = Record<string, unknown>
type RowReference = {
  row: number
  description?: string
  descriptionFr?: string
  costCategory?: string
  costSubsection?: string
  reference?: { field: string; id: string }
  month?: number
}
export type SubmissionPathPart = string | RowReference
export type SubmissionChange = { path: SubmissionPathPart[]; before: unknown; after: unknown }

const businessReferenceTitles = new Map([
  ['applicantRecipientId', 'agreement.applicant_recipients.applicant_recipient'],
  ['egcs_fc_applicantrecipient', 'agreement.applicant_recipients.applicant_recipient'],
  ['fiscalYearId', 'agreement.claims.fiscal_year'],
  ['budgetLineItemId', 'agreement.financial_summary.budget_line'],
  ['egcs_fc_organizationcostcategory', 'agreement.claims.cost_category'],
  ['egcs_fc_fundingsubtype', 'agreement.funding_sources.subtype']
])

export const isSubmissionIdField = (key: string) => key === 'id' || key === 'sourceLineId' || businessReferenceTitles.has(key)

type ClaimAnswerDisplay = ClaimCustomFieldSnapshot[number]['value']
type ClaimScalarAnswerDisplay = Exclude<ClaimAnswerDisplay, { rows: unknown }>

export const claimCustomFieldAnswerLabel = (value: ClaimScalarAnswerDisplay, locale: string, format?: 'decimal') => {
  if (format === 'decimal' && typeof value === 'string') {
    const separator = new Intl.NumberFormat(locale).formatToParts(1.1).find(part => part.type === 'decimal')?.value ?? '.'
    return value.replace('.', separator)
  }
  if (isCanonicalMoney(value)) return formatMoneyText(value, locale)
  if (typeof value === 'number') return new Intl.NumberFormat(locale, { maximumSignificantDigits: 21 }).format(value)
  if (Array.isArray(value)) return value.map(option => locale === 'fr' ? option.fr : option.en).join(', ')
  return value
}

export const claimCustomFieldEvidenceAnswers = (payload: unknown): AgreementCustomFieldPatch | undefined => {
  if (!isSubmissionObject(payload)) return undefined
  const result = AgreementCustomFieldValuesSchema.safeParse(payload.customFields)
  return result.success ? result.data : undefined
}

export const isSubmissionStructuredEvidence = (value: ClaimCustomFieldSnapshot[number]['value'] | undefined):
  value is Extract<ClaimCustomFieldSnapshot[number]['value'], { rows: unknown }> =>
  Boolean(value && typeof value === 'object' && 'rows' in value)

type ClaimAnswerEvidence = {
  key: string
  displayed: ClaimCustomFieldSnapshot[number]['value']
  answers?: AgreementCustomFieldPatch
}

const evidenceValue = (displayed: ClaimAnswerDisplay) => {
  if (Array.isArray(displayed)) return displayed.map(({ en, fr }) => JSON.stringify([en, fr]))
  if (displayed && typeof displayed === 'object') {
    if ('rows' in displayed) {
      return JSON.stringify(displayed.rows.map(row => row.cells.map(({ labelEn, labelFr, value }) => [
        labelEn, labelFr, Array.isArray(value) ? value.map(({ en, fr }) => JSON.stringify([en, fr])).sort() : value
      ])))
    }
    return JSON.stringify(displayed)
  }
  return displayed
}

export const sameClaimCustomFieldEvidence = (before: ClaimAnswerEvidence, after: ClaimAnswerEvidence) =>
  before.answers && after.answers
    ? sameCustomFieldAnswer(before.answers[before.key], after.answers[after.key])
    : sameCustomFieldAnswer(evidenceValue(before.displayed), evidenceValue(after.displayed))

const fiscalMonths = ['apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec', 'jan', 'feb', 'mar'] as const
export const fiscalMonthLabels = fiscalMonths.map(month => `agreement.claims.months.${month}`)

export const isSubmissionObject = (value: unknown): value is SubmissionObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const submissionFieldKey = (key: string) => `submission.fields.${key}`

export type ClaimReferenceComparison = {
  before: ClaimSubmissionReferenceSnapshot | null | undefined
  after: ClaimSubmissionReferenceSnapshot | null
}

const claimReferenceTitle = (key: string) => {
  if (key === 'applicantRecipientId') return 'agreement.claims.submitting_proponent'
  if (key === 'fiscalYearId') return 'agreement.claims.fiscal_year'
}

export const compareUnlabeledSubmissionReference = (input: {
  key: string
  before: unknown
  after: unknown
  unavailable: string
}) => {
  const title = businessReferenceTitles.get(input.key)
  if (!title) return undefined
  const from = PositivePostgresBigintIdSchema.safeParse(input.before).data
  const to = PositivePostgresBigintIdSchema.safeParse(input.after).data
  return {
    title,
    changed: from !== to,
    before: from ? input.unavailable : undefined,
    after: to ? input.unavailable : undefined
  }
}

export const compareClaimReference = (input: {
  key: string
  before: unknown
  after: unknown
  evidence: ClaimReferenceComparison
  locale: string
  unavailable: string
}) => {
  const title = claimReferenceTitle(input.key)
  if (!title) return undefined
  const from = PositivePostgresBigintIdSchema.safeParse(input.before).data
  const to = PositivePostgresBigintIdSchema.safeParse(input.after).data
  const label = (evidence: ClaimSubmissionReferenceSnapshot | null | undefined) => {
    if (input.key === 'fiscalYearId') return evidence?.fiscalYearId
    const recipient = evidence?.applicantRecipientId
    return input.locale === 'fr' ? recipient?.fr || recipient?.en : recipient?.en || recipient?.fr
  }
  return {
    title,
    changed: from !== to,
    before: from ? label(input.evidence.before) ?? input.unavailable : undefined,
    after: to ? label(input.evidence.after) ?? input.unavailable : undefined
  }
}

const rowIdentity = (value: unknown): string | undefined => {
  if (!isSubmissionObject(value)) return undefined
  if (typeof value.id === 'string') return value.id
  if (typeof value.fiscalYearId === 'string') return value.fiscalYearId
  if (typeof value.egcs_fc_fundingsubtype === 'string') return value.egcs_fc_fundingsubtype
  if (typeof value.budgetLineItemId === 'string') return [value.budgetLineItemId, value.month].join('/')
  return undefined
}

const keyedRows = (rows: unknown[]) => {
  const result = new Map<string, { value: unknown; index: number }>()
  for (const [index, value] of rows.entries()) {
    const key = rowIdentity(value)
    if (key === undefined || result.has(key)) return null
    result.set(key, { value, index })
  }
  return result
}

const pairClaimLines = (before: SubmissionObject[], after: SubmissionObject[]) => {
  const matches = matchClaimSubmissionLines(before, after, 'history')
  const remaining = new Set(before.keys())
  for (const index of matches.values()) remaining.delete(index)
  const pairs = after.map((value, index) => {
    let oldIndex = matches.get(index)
    if (oldIndex === undefined) {
      oldIndex = [...remaining].find(candidate => compareSubmissionValues(before[candidate], value).length === 0)
      if (oldIndex !== undefined) remaining.delete(oldIndex)
    }
    return { before: oldIndex === undefined ? undefined : before[oldIndex], after: value, index }
  })
  return [...pairs, ...[...remaining].map(index => ({ before: before[index], after: undefined, index }))]
}

export const pairSubmissionRows = (
  before: unknown[], after: unknown[], field?: string, target?: AgreementSubmissionTarget
) => {
  if (target === 'claim' && field === 'lineItems' && before.every(isSubmissionObject) && after.every(isSubmissionObject)) {
    return pairClaimLines(before, after)
  }
  const oldRows = keyedRows(before)
  const newRows = keyedRows(after)
  if (oldRows && newRows) {
    return [...new Set([...newRows.keys(), ...oldRows.keys()])].map(key => {
      const oldRow = oldRows.get(key)
      const newRow = newRows.get(key)
      return { before: oldRow?.value, after: newRow?.value, index: newRow?.index ?? oldRow?.index ?? 0 }
    })
  }
  return Array.from({ length: Math.max(before.length, after.length) }, (_, index) => ({
    before: before[index], after: after[index], index
  }))
}

const describeRow = (value: unknown, row: number): RowReference => {
  if (!isSubmissionObject(value)) return { row }
  const description = [value.description, value.submittedLineItem, value.egcs_fc_description,
    value.egcs_fc_description_en, value.egcs_fc_costsubsection]
    .find((label): label is string => typeof label === 'string' && label.trim().length > 0)?.trim()
  const descriptionFr = [value.egcs_fc_description_fr, value.egcs_fc_costsubsection_fr]
    .find((label): label is string => typeof label === 'string' && label.trim().length > 0)?.trim()
  const field = ['budgetLineItemId', 'fiscalYearId', 'egcs_fc_fundingsubtype', 'id']
    .find(key => typeof value[key] === 'string' && value[key].length > 0)
  return {
    row,
    ...(typeof value.submittedCostCategory === 'string' && value.submittedCostCategory.trim()
      ? { costCategory: value.submittedCostCategory.trim() }
      : {}),
    ...(typeof value.submittedCostSubsection === 'string' && value.submittedCostSubsection.trim()
      ? { costSubsection: value.submittedCostSubsection.trim() }
      : {}),
    ...(description ? { description } : {}),
    ...(descriptionFr ? { descriptionFr } : {}),
    ...(field && typeof value[field] === 'string' ? { reference: { field, id: value[field] } } : {}),
    ...(typeof value.month === 'number' && fiscalMonthLabels[value.month] ? { month: value.month } : {})
  }
}

const compareRows = (
  before: unknown, after: unknown, path: SubmissionPathPart[], index: number
): SubmissionChange[] => compareSubmissionValues(before, after, [...path, describeRow(after ?? before, index + 1)])

export const compareSubmissionValues = (
  before: unknown, after: unknown, path: SubmissionPathPart[] = [],
  target?: AgreementSubmissionTarget
): SubmissionChange[] => {
  if (Object.is(before, after)) return []
  if (isCanonicalMoney(before) && isCanonicalMoney(after)) {
    return before.amount === after.amount && before.currency === after.currency ? [] : [{ path, before, after }]
  }
  if (isSubmissionObject(before) && isSubmissionObject(after)) {
    return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap(key =>
      compareSubmissionValues(
        Object.hasOwn(before, key) ? before[key] : undefined,
        Object.hasOwn(after, key) ? after[key] : undefined,
        [...path, key],
        target
      ))
  }
  if (Array.isArray(before) && Array.isArray(after)) {
    const field = path.at(-1) === 'lineItems' ? 'lineItems' : undefined
    return pairSubmissionRows(before, after, field, path.length === 1 ? target : undefined).flatMap(row => compareRows(row.before, row.after, path, row.index))
  }
  return [{ path, before, after }]
}
