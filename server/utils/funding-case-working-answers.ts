import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'

const answered = z.looseObject({ answers: z.record(z.string(), z.json()) })
const items = z.looseObject({ items: z.array(answered).min(1) })
const wrapped = z.looseObject({ payload: items })

const withoutAnswers = (item: z.infer<typeof answered>) => {
  const { answers: _answers, ...metadata } = item
  return metadata
}

const readApplication = (application: unknown) => {
  const envelope = wrapped.safeParse(application)
  if (envelope.success) {
    const forms = envelope.data.payload.items
    const metadata = { ...envelope.data, payload: { ...envelope.data.payload, items: forms.map(withoutAnswers) } }
    return { kind: 'wrapped', metadata, forms }
  }
  const direct = items.safeParse(application)
  if (direct.success) {
    const forms = direct.data.items
    return { kind: 'direct', metadata: { ...direct.data, items: forms.map(withoutAnswers) }, forms }
  }
  const single = answered.safeParse(application)
  if (single.success) return { kind: 'single', metadata: withoutAnswers(single.data), forms: [single.data] }
}

type Group = { repeatFor?: string; groups: Group[] }
const group: z.ZodType<Group> = z.lazy(() => z.object({ repeatFor: z.string().optional(), groups: z.array(group) }))
const portalVersion = z.object({ schemaVersion: z.literal(6) })
const portalDefinition = portalVersion.extend({
  questions: z.array(z.object({
    id: z.string(),
    type: z.string(),
    columns: z.array(z.object({ id: z.string() })).optional()
  })).min(1),
  pages: z.array(z.object({ groups: z.array(group) })).min(1)
})

const collectRepeatSources = (groups: Group[], sources: Set<string>) => {
  for (const child of groups) {
    if (child.repeatFor) sources.add(child.repeatFor)
    collectRepeatSources(child.groups, sources)
  }
}

const rowId = z.string().regex(/^r_[a-zA-Z0-9_-]{1,40}$/)
const textMap = z.record(z.string(), z.string())
const list = z.array(z.strictObject({ id: rowId, value: z.string() }))
const table = z.array(z.strictObject({ id: rowId, cells: textMap }))
const choices = z.array(z.string()).refine(values => new Set(values).size === values.length)
const bilingual = z.strictObject({ en: z.string(), fr: z.string() })
const budgetRow = z.strictObject({
  id: rowId, fiscalYearId: z.string(), costItemId: z.string(), subsection: z.string(), description: z.string(),
  currency: z.string(), totalCost: z.string(), programFunding: z.string(), percentage: z.string(),
  otherFunding: z.array(z.strictObject({ id: rowId, subtypeId: z.string(), amount: z.string(), description: bilingual }))
})
const activityRow = z.strictObject({
  id: rowId, name: bilingual, description: bilingual, expectedResults: bilingual, startDate: z.string(), endDate: z.string(),
  outcomeIds: choices, responsiblePartyIds: choices
})
const structuredParts = {
  address: new Set(['street1', 'street2', 'street3', 'city', 'country', 'subdivision', 'postalCode', 'mainPhone', 'extension',
    'federalRidingId', 'gcAddressId', 'latitude', 'longitude']),
  contact: new Set(['name', 'title', 'businessPhone', 'extension', 'language', 'jobTitleEn', 'jobTitleFr', 'primaryAccount', 'email'])
}

const readSerializedAnswer = (raw: unknown): unknown => {
  if (typeof raw !== 'string') return undefined
  try {
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}

const uniqueRowIds = (rows: { id: string }[]) => new Set(rows.map(row => row.id)).size === rows.length

const validPortalEdit = (
  question: z.infer<typeof portalDefinition>['questions'][number],
  previous: unknown,
  next: unknown,
  fixedRows: boolean
): boolean => {
  if (typeof previous !== 'string' || typeof next !== 'string') return false
  switch (question.type) {
    case 'text':
    case 'textarea':
    case 'select':
      return true
    case 'email':
      return next === '' || z.email().safeParse(next).success
    case 'number':
      return next === '' || (/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(next) && Number.isFinite(Number(next)))
    case 'currency':
      return next === '' || /^-?\d+(?:\.\d{1,2})?$/.test(next)
    case 'date':
      return next === '' || z.iso.date().safeParse(next).success
    case 'address':
    case 'contact': {
      const parts = textMap.safeParse(readSerializedAnswer(next || '{}'))
      const allowed = structuredParts[question.type]
      return parts.success && Object.keys(parts.data).every(key => allowed.has(key))
    }
    case 'checkboxes':
    case 'multiselect':
      return choices.safeParse(readSerializedAnswer(next || '[]')).success
    case 'list': {
      const rows = list.safeParse(readSerializedAnswer(next || '[]'))
      if (!rows.success || !uniqueRowIds(rows.data)) return false
      if (!fixedRows) return true
      const captured = list.safeParse(readSerializedAnswer(previous || '[]'))
      return captured.success && isDeepStrictEqual(captured.data.map(row => row.id), rows.data.map(row => row.id))
    }
    case 'table': {
      const rows = table.safeParse(readSerializedAnswer(next || '[]'))
      const columns = new Set(question.columns?.map(column => column.id))
      return rows.success && uniqueRowIds(rows.data)
        && rows.data.every(row => Object.keys(row.cells).every(key => columns.has(key)))
    }
    case 'budget':
    case 'activities': {
      const row = question.type === 'budget' ? budgetRow : activityRow
      const grant = z.strictObject({ version: z.literal(1), rows: z.array(row) }).safeParse(readSerializedAnswer(next))
      return grant.success && uniqueRowIds(grant.data.rows)
    }
    default:
      return false
  }
}

const hasOnlyPortalAnswerChanges = (
  pinned: z.infer<typeof answered>,
  proposed: z.infer<typeof answered>
): boolean => {
  if (!portalVersion.safeParse(pinned.definition).success) return true
  if (isDeepStrictEqual(pinned.answers, proposed.answers)) return true

  const definition = portalDefinition.safeParse(pinned.definition)
  if (!definition.success || Object.keys(pinned.answers).length !== Object.keys(proposed.answers).length) return false

  const questions = new Map(definition.data.questions.map(question => [question.id, question]))
  const repeatSources = new Set<string>()
  for (const page of definition.data.pages) collectRepeatSources(page.groups, repeatSources)
  return Object.entries(pinned.answers).every(([key, previous]) => {
    if (!Object.hasOwn(proposed.answers, key)) return false
    const next = proposed.answers[key]
    if (isDeepStrictEqual(previous, next)) return true
    const question = questions.get(key.split('@')[0] ?? '')
    return question !== undefined && validPortalEdit(question, previous, next, repeatSources.has(question.id))
  })
}

export const hasOnlyIntakeAnswerChanges = (pinned: unknown, proposed: unknown): boolean => {
  const captured = readApplication(pinned)
  const working = readApplication(proposed)
  if (!captured || !working || captured.kind !== working.kind || !isDeepStrictEqual(captured.metadata, working.metadata)) return false
  return captured.forms.every((form, index) => {
    const edited = working.forms[index]
    return edited !== undefined && hasOnlyPortalAnswerChanges(form, edited)
  })
}
