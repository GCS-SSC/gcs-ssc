import { COUNTRIES_ENUM, JURISDICTION_ENUM } from '../../shared/constants/enums'

export type SubmittedAnswer = {
  label: string
  text?: string
  children?: SubmittedAnswer[]
  columns?: string[]
  rows?: string[][]
  field?: SubmittedField
}
export type SubmittedSection = { title: string; description: string; answers: SubmittedAnswer[] }
export type SubmittedForm = { title: string; description: string; sections: SubmittedSection[] }
export type SubmittedApplication = { submittedAt: string; forms: SubmittedForm[] }
type Data = Record<string, unknown>
export type SubmittedField = { itemId: string; key: string; question: Data; value: string; fixedRows: boolean }
const editableTypes = new Set(['text', 'textarea', 'email', 'number', 'date', 'currency', 'address', 'contact', 'select', 'checkboxes', 'multiselect', 'list', 'table', 'budget', 'activities'])
export const submissionRecord = (value: unknown): Data =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Data : {}
const structuredPart = (key: string, label: string, required = false) => ({
  key, label: `admin_common.fields.egcs_cn_${label}`, required
})
export const submittedStructuredParts = {
  address: [
    structuredPart('street1', 'street1', true),
    structuredPart('street2', 'street2'),
    structuredPart('street3', 'street3'),
    structuredPart('city', 'addresscity', true),
    structuredPart('country', 'addresscountry', true),
    structuredPart('subdivision', 'addresssubdivision', true),
    structuredPart('postalCode', 'postalcodezipcode', true),
    structuredPart('mainPhone', 'mainphone', true),
    structuredPart('extension', 'mainphoneextension'),
    structuredPart('federalRidingId', 'federalridingid', true),
    structuredPart('gcAddressId', 'gcaddressid'),
    structuredPart('latitude', 'latitude'),
    structuredPart('longitude', 'longitude')
  ],
  contact: [
    structuredPart('name', 'name', true),
    structuredPart('title', 'title'),
    structuredPart('businessPhone', 'businessphone'),
    structuredPart('extension', 'businessphoneextension'),
    structuredPart('language', 'generallanguagepreference', true),
    structuredPart('jobTitleEn', 'jobtitle_en', true),
    structuredPart('jobTitleFr', 'jobtitle_fr', true),
    structuredPart('primaryAccount', 'primaryaccount', true),
    structuredPart('email', 'email', true)
  ]
}
export type SubmittedStructuredKind = keyof typeof submittedStructuredParts
const isStructuredKind = (type: unknown): type is SubmittedStructuredKind => type === 'address' || type === 'contact'
const hasCanadianAddress = (answer: Data) => typeof answer.country === 'string' && answer.country.trim().toUpperCase() === 'CA'
export const normalizeSubmittedPart = (key: string, value: string, answer: Data) =>
  key === 'country' || (key === 'subdivision' && hasCanadianAddress(answer)) ? value.trim().toUpperCase() : value

export const submittedPartChoices = (key: string, answer: Data, locale: string, translate: (key: string) => string) => {
  if (key === 'country') {
    const regions = new Intl.DisplayNames([locale], { type: 'region' })
    return COUNTRIES_ENUM.map(code => ({ value: code.toUpperCase(), label: regions.of(code.toUpperCase()) ?? code }))
      .sort((left, right) => left.label.localeCompare(right.label, locale))
  }
  if (key === 'subdivision' && hasCanadianAddress(answer)) {
    return JURISDICTION_ENUM.map(code => ({ value: code.toUpperCase(), label: code.toUpperCase() }))
  }
  if (key === 'language') return ['eng', 'fra'].map(value => ({ value, label: translate(`enums.language_preference.${value}`) }))
  if (key === 'primaryAccount') return ['yes', 'no'].map(value => ({ value, label: translate(`submitted_application.${value}`) }))
  return []
}

export const submittedCurrencyPattern = /^-?\d+(?:\.\d{1,2})?$/
export const displaySubmittedCurrency = (value: string, locale: string) =>
  locale.startsWith('fr') && submittedCurrencyPattern.test(value) ? value.replace('.', ',') : value

export const submittedPayload = (value: unknown) => {
  const record = submissionRecord(value)
  return Array.isArray(submissionRecord(record.payload).items) ? submissionRecord(record.payload) : record
}
export const submissionRecords = (value: unknown): Data[] => Array.isArray(value) ? value.map(submissionRecord) : []
export const submissionItemId = (item: Data) => {
  const id = item.itemId ?? item.id
  return typeof id === 'string' && id.length > 0 ? id : null
}
const strings = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
const scalar = (value: unknown): string => value === null || value === undefined ? '' : String(value)
export const decodeSubmittedAnswer = (value: unknown): unknown => {
  if (typeof value !== 'string' || !['[', '{'].includes(value.trim().charAt(0))) return value
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}
export const submissionLabel = (value: unknown, locale: string, fallback = ''): string => {
  if (typeof value === 'string') return value
  const data = submissionRecord(value)
  return scalar(data[locale] || data.en || data.fr || fallback)
}
export const readSubmittedApplication = (
  snapshot: unknown, locale: string, translate: (key: string) => string, editable = false
): SubmittedApplication => {
  const source = submittedPayload(snapshot)
  const label = (value: unknown, fallback = '') => submissionLabel(value, locale, fallback)
  const word = (key: string) => translate(`submitted_application.${key}`)
  const humanKey = (key: string) => key.replace(/[_-]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2')
  const generic = (name: string, value: unknown): SubmittedAnswer => {
    const parsed = decodeSubmittedAnswer(value)
    if (Array.isArray(parsed)) return { label: name, children: parsed.map((entry, index) => generic(`${word('entry')} ${index + 1}`, entry)) }
    if (parsed !== null && typeof parsed === 'object') {
      const data = submissionRecord(parsed)
      if (Object.keys(data).every(key => ['en', 'fr'].includes(key))) return { label: name, text: label(data) }
      return { label: name, children: Object.entries(data).map(([key, entry]) => generic(humanKey(key), entry)) }
    }
    return { label: name, text: typeof parsed === 'boolean' ? word(parsed ? 'yes' : 'no') : scalar(parsed) }
  }
  const forms: SubmittedForm[] = []
  for (const item of submissionRecords(source.items)) {
    const itemId = submissionItemId(item)
    const definition = submissionRecord(item.definition)
    const questions = submissionRecords(definition.questions)
    const answers = submissionRecord(item.answers)
    const used = new Set<string>()
    const repeatSources = new Set<string>()
    const collectRepeatSources = (containers: unknown) => {
      for (const container of submissionRecords(containers)) {
        if (typeof container.repeatFor === 'string') repeatSources.add(container.repeatFor)
        collectRepeatSources([...submissionRecords(container.groups), ...submissionRecords(container.sections), ...submissionRecords(container.subsections)])
      }
    }
    collectRepeatSources(definition.pages)
    const questionMap = new Map(questions.map(question => [scalar(question.id), question]))
    const choiceLabel = (options: unknown, value: unknown) => {
      const choice = submissionRecords(options).find(option => scalar(option.value ?? option.id) === scalar(value))
      return choice ? label(choice.label, scalar(value)) : scalar(value)
    }
    const readAnswer = (questionId: string, path: string[]): SubmittedAnswer | null => {
      const key = [questionId, ...path].join('@')
      if (!Object.prototype.hasOwnProperty.call(answers, key)) return null
      used.add(key)
      const question = questionMap.get(questionId) ?? {}
      const name = label(question.label, humanKey(questionId))
      const value = decodeSubmittedAnswer(answers[key])
      const config = submissionRecord(question.config)
      if (typeof answers[key] === 'string' && ['text', 'textarea', 'email', 'number', 'date', 'computed'].includes(scalar(question.type))) {
        return { label: name, text: scalar(answers[key]) }
      }
      if (question.type === 'currency' && typeof answers[key] === 'string') {
        const raw = answers[key]
        const currency = typeof question.currency === 'string' ? question.currency : ''
        return { label: name, text: raw ? `${displaySubmittedCurrency(raw, locale)} ${currency}`.trim() : '' }
      }
      if (question.type === 'attestation' && (value === 'yes' || value === 'no')) return { label: name, text: word(value) }
      if (isStructuredKind(question.type) && value !== null && typeof value === 'object' && !Array.isArray(value)) {
        const parts = submittedStructuredParts[question.type]
        const data = submissionRecord(value)
        const children = parts.flatMap(part => {
          const raw = data[part.key]
          if (raw === '' || !Object.hasOwn(data, part.key)) return []
          if (typeof raw !== 'string') return [generic(translate(part.label), raw)]
          const normalized = normalizeSubmittedPart(part.key, raw, data)
          const choice = submittedPartChoices(part.key, data, locale, translate).find(option => option.value === normalized)
          return [{ label: translate(part.label), text: choice?.label ?? raw }]
        })
        const extras = Object.entries(data).filter(([key]) => !parts.some(part => part.key === key))
        return { label: name, children: [...children, ...extras.map(([key, entry]) => generic(humanKey(key), entry))] }
      }
      if (question.type === 'select' || question.type === 'radio') return { label: name, text: choiceLabel(question.options, value) }
      if (question.type === 'checkboxes' || question.type === 'multiselect') {
        if (Array.isArray(value)) return { label: name, text: value.map(entry => choiceLabel(question.options, entry)).join('\n') }
      }
      if (question.type === 'list' || question.type === 'repeat') {
        if (Array.isArray(value) && value.every(entry => typeof submissionRecord(entry).id === 'string')) return { label: name, text: submissionRecords(value).map((entry, index) => scalar(entry.value) || `${word('entry')} ${index + 1}`).join('\n') }
      }
      if (question.type === 'table' && Array.isArray(value) && value.every(entry => typeof submissionRecord(entry).id === 'string' && Object.hasOwn(submissionRecord(entry), 'cells'))) {
        const columns = submissionRecords(question.columns)
        const rows = submissionRecords(value)
        const known = new Set(columns.map(column => scalar(column.id)))
        const extras = [...new Set(rows.flatMap(row => Object.keys(submissionRecord(row.cells))))].filter(column => !known.has(column))
        const ids = [...columns.map(column => scalar(column.id)), ...extras]
        return { label: name, columns: [...columns.map(column => label(column.label, scalar(column.id))), ...extras.map(humanKey)], rows: rows.map(row => ids.map(column => scalar(submissionRecord(row.cells)[column]))) }
      }
      if (question.type === 'budget' || question.type === 'activities') {
        const structured = submissionRecord(value)
        if (Array.isArray(structured.rows)) {
          const references: Record<string, unknown> = { fiscalYearId: config.fiscalYears, costItemId: config.costItems, subtypeId: config.fundingSubtypes, outcomeIds: config.outcomes, responsiblePartyIds: config.responsibleParties }
          const names: Record<string, string> = { fiscalYearId: 'fiscal_year', costItemId: 'cost_item', subsection: 'subsection', description: 'description', currency: 'currency', totalCost: 'total_cost', programFunding: 'program_funding', percentage: 'percentage', otherFunding: 'other_funding', subtypeId: 'funding_source', amount: 'amount', name: 'name', expectedResults: 'expected_results', startDate: 'start_date', endDate: 'end_date', outcomeIds: 'outcomes', responsiblePartyIds: 'responsible_parties' }
          const rowAnswer = (row: Data, index: number): SubmittedAnswer => ({
            label: label(row.name, choiceLabel(config.costItems, row.costItemId) || `${word('entry')} ${index + 1}`),
            children: Object.entries(row).filter(([field]) => field !== 'id' && field !== 'name').map(([field, entry]) => {
              if (field === 'otherFunding' && Array.isArray(entry)) return { label: word('other_funding'), children: submissionRecords(entry).map((funding, fundingIndex) => rowAnswer(funding, fundingIndex)) }
              const fieldName = names[field] ? word(names[field]) : humanKey(field)
              if (references[field]) return { label: fieldName, text: Array.isArray(entry) ? entry.map(reference => choiceLabel(references[field], reference)).join('\n') : choiceLabel(references[field], entry) }
              return generic(fieldName, entry)
            })
          })
          const savedRows = submissionRecords(structured.rows)
          if (question.type === 'budget') {
            const summary: SubmittedAnswer = {
              label: word('budget_summary'),
              columns: ['cost_item', 'fiscal_year', 'total_cost', 'program_funding'].map(word),
              rows: savedRows.map(row => [choiceLabel(config.costItems, row.costItemId), choiceLabel(config.fiscalYears, row.fiscalYearId), `${scalar(row.totalCost)} ${scalar(row.currency)}`.trim(), `${scalar(row.programFunding)} ${scalar(row.currency)}`.trim()])
            }
            const summarizedFields = new Set(['costItemId', 'fiscalYearId', 'totalCost', 'programFunding', 'currency'])
            const details = savedRows.map((row, index) => rowAnswer(Object.fromEntries(Object.entries(row).filter(([field]) => !summarizedFields.has(field))), index))
            details.forEach((detail, index) => {
              detail.label = choiceLabel(config.costItems, savedRows[index]?.costItemId) || detail.label
            })
            return { label: name, children: [summary, ...details] }
          }
          return { label: name, children: savedRows.map(rowAnswer) }
        }
      }
      return generic(name, value)
    }
    const answerFor = (questionId: string, path: string[], placed = true): SubmittedAnswer | null => {
      const key = [questionId, ...path].join('@')
      const question = questionMap.get(questionId)
      const value = answers[key]
      const saved = readAnswer(questionId, path)
      if (!editable || !placed || !question || !itemId || typeof value !== 'string' || !editableTypes.has(scalar(question.type))) return saved
      if (isStructuredKind(question.type) && value !== '') {
        const decoded = decodeSubmittedAnswer(value)
        const data = submissionRecord(decoded)
        const parts = submittedStructuredParts[question.type]
        if (data !== decoded || Object.entries(data).some(([key, part]) => typeof part !== 'string' || !parts.some(part => part.key === key))) return saved
      }
      return saved && { ...saved, field: { itemId, key, question, value, fixedRows: repeatSources.has(questionId) } }
    }
    const containerAnswers = (container: Data, path: string[]): SubmittedAnswer[] => {
      const direct = strings(container.questionIds).map(questionId => answerFor(questionId, path)).filter(answer => answer !== null)
      const children = [...submissionRecords(container.groups), ...submissionRecords(container.sections), ...submissionRecords(container.subsections)]
      return [...direct, ...children.flatMap(group => {
        const repeatFor = scalar(group.repeatFor)
        const entries = repeatFor ? submissionRecords(decodeSubmittedAnswer(answers[[repeatFor, ...path].join('@')])) : [null]
        return entries.flatMap((entry, index) => {
          const nextPath = entry ? [...path, scalar(entry.id)] : path
          const children = containerAnswers(group, nextPath)
          const groupLabel = label(group.title, word('entry'))
          const entryLabel = scalar(entry?.value) || String(index + 1)
          return children.length
            ? [{
                label: entry ? (groupLabel.includes('{{') ? groupLabel.replace(/\{\{\s*item\s*\}\}/g, entryLabel) : `${groupLabel} ${entryLabel}`) : groupLabel,
                children
              }]
            : []
        })
      })]
    }
    const pages = submissionRecords(definition.pages)
    const sections: SubmittedSection[] = (pages.length ? pages : [{ questionIds: questions.map(question => scalar(question.id)), title: word('answers') }]).map(page => ({
      title: label(page.title), description: label(page.description),
      answers: containerAnswers(page, [])
    })).filter(section => section.answers.length > 0)
    const remaining = Object.keys(answers).filter(key => !used.has(key)).map(key => {
      const [questionId = key, ...path] = key.split('@')
      const answer = answerFor(questionId, path, false) ?? generic(humanKey(key), answers[key])
      if (path.length) answer.label = `${answer.label} (${path.join(' / ')})`
      return answer
    })
    if (remaining.length) sections.push({ title: word('additional_answers'), description: '', answers: remaining })
    if (sections.length || Object.keys(definition).length) forms.push({ title: label(definition.title, word('form')), description: label(definition.description), sections })
  }
  if (!forms.length && Object.keys(source).length) {
    forms.push({ title: word('title'), description: '', sections: [{ title: word('answers'), description: '', answers: Object.entries(source).map(([key, value]) => generic(humanKey(key), value)) }] })
  }
  return { submittedAt: scalar(source.submittedAt), forms }
}
