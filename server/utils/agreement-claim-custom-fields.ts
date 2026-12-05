import { createError, type H3Event } from 'h3'
import { sql, type Kysely, type Transaction } from 'kysely'
import { readAssignedAgencyCustomFieldDefinitions } from '../database/stream-custom-field-definitions'
import { useEvent } from 'nitropack/runtime'
import { z } from 'zod'
import { changedCustomFieldAnswers, sameCustomFieldAnswer } from '~~/shared/utils/agreement-custom-field-answers'
import type { FundingCaseAgreementClaimPatch } from '~~/shared/types/schemas/funding-case-agreement'
import type { AgreementSubmissionEditSection } from '~~/shared/types/agreement-submission-database'
import type { Database } from '~~/shared/types/database'
import {
  agreementCustomFieldMergeSchema,
  customFieldNumberHasAnswer,
  PersistedClaimCustomFieldDefinitionsSchema,
  type AgreementCustomFieldPatch,
  type AgreementCustomFieldValues,
  type AssignedAgencyCustomFieldDefinition
} from '~~/shared/types/schemas/agreement-custom-fields'
import { assertAgreementCurrency } from './agreement-currency'
import { resolveValidationDetails, throwApiError } from './api-errors'
import { parseI18n } from './api-validate'
import { resolveRequestLocale } from './request-locale'
import { financialCustomFieldSectionKey } from '~~/shared/utils/financial-custom-field-sections'
import { recordSubmissionEditComments } from './agreement-submission-edit-comments'

export const parsePersistedClaimCustomFieldDefinitions = async (stored: unknown, event?: H3Event, target: 'claim' | 'forecast' = 'claim') => {
  const parsed = PersistedClaimCustomFieldDefinitionsSchema.safeParse(stored)
  if (parsed.success) return parsed.data

  const code = `${target.toUpperCase()}_CUSTOM_FIELD_DEFINITIONS_INVALID`
  const key = `apiErrors.agreement.${target}_custom_field_definitions_invalid`
  if (!event) {
    try {
      event = useEvent()
    // eslint-disable-next-line no-empty
    } catch {}
  }
  if (event) await throwApiError(event, { statusCode: 500, code, key })
  const label = target === 'claim' ? 'Claim' : 'Forecast'
  const message = `Stored ${label} custom field definitions are invalid.`
  throw createError({ statusCode: 500, message, data: { code, message, translation: { key } } })
}

export const assertClaimCustomFieldDefinitionsAnswerable = async (
  definitions: AssignedAgencyCustomFieldDefinition[], event?: H3Event, target: 'claim' | 'forecast' = 'claim'
): Promise<void> => {
  const field = definitions.find(field => field.egcs_tp_required && (
    (field.egcs_ay_kind === 'relational' && !field.options.some(option => option.egcs_ay_active)) ||
    (field.egcs_ay_kind === 'number' && !customFieldNumberHasAnswer(field)) ||
    (field.egcs_ay_structure?.kind === 'repeating' && field.egcs_ay_structure.fields
      .some(child => child.required && (
        (child.kind === 'relational' && !child.options?.length) ||
        (child.kind === 'number' && !customFieldNumberHasAnswer({
          egcs_ay_minimum: child.minimum,
          egcs_ay_maximum: child.maximum,
          egcs_ay_decimalplaces: child.decimalPlaces
        }))
      )))
  ))
  if (!field) return
  const code = `${target.toUpperCase()}_CUSTOM_FIELD_UNANSWERABLE`
  if (event) {
    await throwApiError(event, {
      statusCode: 409, code, key: `apiErrors.agreement.${target}_custom_field_unanswerable`,
      params: { field: resolveRequestLocale(event) === 'fr' ? field.egcs_ay_name_fr : field.egcs_ay_name_en }
    })
  }
  throw createError({
    statusCode: 409,
    data: { code },
    message: `Required ${target === 'claim' ? 'Claim' : 'Forecast'} custom field "${field.egcs_ay_name_en}" has no valid answer.`
  })
}

export const validateClaimCustomFields = async (
  event: H3Event,
  definitions: unknown,
  input: {
    current?: AgreementCustomFieldValues
    answers: AgreementCustomFieldPatch
    requireAnswers: boolean
    path: 'egcs_fc_customfields' | 'customFields'
    currency: string
    target?: 'claim' | 'forecast'
  }
) => {
  const parsed = await parsePersistedClaimCustomFieldDefinitions(definitions, event, input.target)
  const schema = claimCustomFieldAnswerSchema(parsed, input)
  const result = await parseI18n(event, schema, { [input.path]: input.answers })
  return result[input.path] ?? {}
}

const claimCustomFieldAnswerSchema = (
  definitions: AssignedAgencyCustomFieldDefinition[],
  input: {
    current?: AgreementCustomFieldValues
    requireAnswers: boolean
    path: 'egcs_fc_customfields' | 'customFields'
    currency: string
  }
) => {
  const schema = agreementCustomFieldMergeSchema(definitions, input.current ?? {}, {
    requireAnswers: input.requireAnswers,
    labelRequiredAnswers: true,
    currency: input.currency
  }).superRefine((values, ctx) => {
    for (const [id, value] of Object.entries(values)) {
      if (typeof value === 'string' && (value.includes('\0') || /\p{Surrogate}/u.test(value))) {
        ctx.addIssue({ code: 'custom', path: [id], message: 'validation.invalid_text_character' })
      }
    }
  })
  return z.object({ [input.path]: schema })
}

export const assertClaimCustomFieldsComplete = async (event: H3Event, db: Kysely<Database>, id: string, target: 'claim' | 'forecast' = 'claim') => {
  const { schema, input } = await loadFinancialCustomFieldCompletionValidation(event, db, id, target)
  await parseI18n(event, schema, input)
}

export const getFinancialCustomFieldCompletionDetails = async (
  event: H3Event, db: Kysely<Database>, id: string, target: 'claim' | 'forecast'
) => {
  const { schema, input } = await loadFinancialCustomFieldCompletionValidation(event, db, id, target)
  const result = await schema.safeParseAsync(input)
  return result.success ? [] : await resolveValidationDetails(event, result.error)
}

const loadFinancialCustomFieldCompletionValidation = async (
  event: H3Event, db: Kysely<Database>, id: string, target: 'claim' | 'forecast'
) => {
  const claim = await db.selectFrom(target === 'claim' ? 'Funding_Case_Agreement_Claim' : 'Funding_Case_Agreement_Forecast')
    .select(['egcs_fc_customfields', 'egcs_fc_customfielddefinitions', 'egcs_fc_fundingagreement'])
    .where('id', '=', id).where('_deleted', '=', false).executeTakeFirstOrThrow()
  const currency = await assertAgreementCurrency(event, db, claim.egcs_fc_fundingagreement)
  const definitions = await parsePersistedClaimCustomFieldDefinitions(claim.egcs_fc_customfielddefinitions, event, target)
  const schema = claimCustomFieldAnswerSchema(definitions, {
    requireAnswers: true,
    currency,
    path: 'egcs_fc_customfields'
  })
  return { schema, input: { egcs_fc_customfields: claim.egcs_fc_customfields } }
}

export type FinancialFieldReceipt = {
  event: H3Event
  answers?: AgreementCustomFieldPatch
  portalDefinitions?: unknown[]
}

export const trustedPortalFieldAnswers = (answers: AgreementCustomFieldPatch = {}): AgreementCustomFieldValues =>
  Object.fromEntries(Object.entries(answers).flatMap(([id, value]) => value === null ? [] : [[id, value]]))

export const captureFinancialCustomFields = async (
  db: Kysely<Database>, streamId: string, target: 'claim' | 'forecast', currency: string | undefined,
  receipt?: FinancialFieldReceipt, event?: H3Event
) => {
  const portalDefinitions = receipt?.portalDefinitions
  const source = portalDefinitions ?? await readAssignedAgencyCustomFieldDefinitions(db, streamId, target)
  const definitions = (await parsePersistedClaimCustomFieldDefinitions(source, receipt?.event ?? event, target))
    .filter(field => field.egcs_tp_active)
  if (portalDefinitions === undefined) await assertClaimCustomFieldDefinitionsAnswerable(definitions, receipt?.event ?? event, target)
  const answers = !receipt
    ? {}
    : portalDefinitions !== undefined
      ? trustedPortalFieldAnswers(receipt.answers)
      : await validateClaimCustomFields(receipt.event, definitions, {
          target, answers: receipt.answers ?? {}, requireAnswers: true, path: 'customFields',
          currency: z.string().parse(currency)
        })
  return {
    egcs_fc_customfielddefinitions: sql<AssignedAgencyCustomFieldDefinition[]>`${JSON.stringify(definitions)}::jsonb`,
    egcs_fc_customfields: answers
  }
}

export const prepareFinancialCustomFieldPatch = async (
  event: H3Event, db: Transaction<Database>, input: {
    target: 'claim' | 'forecast'
    id: string
    agreementId: string
    definitions: unknown
    current: AgreementCustomFieldValues
    patch: Pick<FundingCaseAgreementClaimPatch, 'egcs_fc_customfields' | 'customFieldPrecondition' | 'customFieldComments'>
  }
) => {
  const { target, id, agreementId, definitions, current, patch } = input
  const { egcs_fc_customfields: changes, customFieldPrecondition } = patch
  if (changes === undefined) return undefined
  if (customFieldPrecondition) {
    const submission = await db.selectFrom('Funding_Case_Agreement_Submission').select('egcs_fc_revision')
      .where('egcs_fc_target', '=', target)
      .where('egcs_fc_result', '=', id)
      .where('_deleted', '=', false)
      .executeTakeFirst()
    if (customFieldPrecondition.submissionRevision !== (submission?.egcs_fc_revision ?? null)) {
      return await throwApiError(event, { statusCode: 409, code: 'SUBMISSION_STALE', key: 'submission.errors.stale' })
    }
  }
  const answers = await validateClaimCustomFields(event, definitions, {
    target, current, answers: changes, requireAnswers: false, path: 'egcs_fc_customfields',
    currency: await assertAgreementCurrency(event, db, agreementId)
  })
  const changedKeys = Object.keys(changedCustomFieldAnswers(current, answers))
  if (customFieldPrecondition && changedKeys.some(key =>
    !sameCustomFieldAnswer(current[key], customFieldPrecondition.previousAnswers[key])
  )) {
    return await throwApiError(event, {
      statusCode: 409, code: `${target.toUpperCase()}_ANSWERS_STALE`, key: `apiErrors.agreement.${target}_answers_stale`
    })
  }
  if (changedKeys.length === 0) return undefined

  const fields = await parsePersistedClaimCustomFieldDefinitions(definitions, event, target)
  const sections = new Map<string, AgreementSubmissionEditSection>()
  for (const field of fields.filter(item => changedKeys.includes(item.id))) {
    const section = field.section
    sections.set(financialCustomFieldSectionKey(field), section
      ? { id: section.id, en: section.egcs_tp_name_en, fr: section.egcs_tp_name_fr }
      : { id: null })
  }
  await recordSubmissionEditComments(event, db, { kind: target, id }, {
    kind: 'custom-fields', sections, texts: patch.customFieldComments
  })

  return Object.fromEntries(Object.entries(answers).map(([key, answer]) => {
    const previous = current[key]
    return [key, previous !== undefined && sameCustomFieldAnswer(previous, answer) ? previous : answer]
  }))
}
