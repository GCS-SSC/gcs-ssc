import { z } from 'zod'
import { RequiredDateSchema } from './form-input'
import { PositivePostgresBigintIdSchema } from './common'

const requiredText = (max?: number) => {
  const schema = z.string({ error: 'validation.required' }).trim().min(1, { error: 'validation.required' })
  return max ? schema.max(max, { error: 'validation.max_length' }) : schema
}
const uniqueIds = z.array(PositivePostgresBigintIdSchema).refine(
  ids => new Set(ids.map(String)).size === ids.length, { error: 'validation.duplicate' }
)
const attachmentTypes = z.array(z.object({
  id: PositivePostgresBigintIdSchema,
  egcs_fo_isinternal: z.boolean()
}).strict()).max(100, { error: 'validation.max_length' }).refine(
  rows => new Set(rows.map(row => String(row.id))).size === rows.length,
  { error: 'validation.duplicate' }
)
const jsonObject = z.record(z.string(), z.json())

export const FundingOpportunityBaseSchema = z.object({
  egcs_fo_transferpaymentstreams: uniqueIds.min(1, { error: 'validation.required' }).max(100, { error: 'validation.max_length' }),
  egcs_fo_datestart: RequiredDateSchema,
  egcs_fo_dateend: RequiredDateSchema,
  egcs_fo_name_en: requiredText(255),
  egcs_fo_name_fr: requiredText(255),
  egcs_fo_objective_en: requiredText(),
  egcs_fo_objective_fr: requiredText(),
  egcs_fo_applicationschema: jsonObject.nullable()
})

export const FundingOpportunityFormSchema = FundingOpportunityBaseSchema.refine(
  value => value.egcs_fo_dateend >= value.egcs_fo_datestart,
  { message: 'validation.date_range', path: ['egcs_fo_dateend'] }
)
export const FundingOpportunityCreateSchema = FundingOpportunityBaseSchema.strict().refine(
  value => value.egcs_fo_dateend >= value.egcs_fo_datestart,
  { message: 'validation.date_range', path: ['egcs_fo_dateend'] }
)
export const FundingOpportunityPatchSchema = FundingOpportunityBaseSchema.extend({
  egcs_fo_status: PositivePostgresBigintIdSchema,
  intakeAssignment: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('group'), id: PositivePostgresBigintIdSchema }).strict(),
    z.object({ kind: z.literal('user'), id: PositivePostgresBigintIdSchema }).strict()
  ]).nullable(),
  egcs_fo_reviewsetups: uniqueIds,
  egcs_fo_workflowsetups: uniqueIds,
  egcs_fo_attachmenttypes: attachmentTypes
}).partial().superRefine((value, context) => {
  if (value.egcs_fo_dateend && value.egcs_fo_datestart && value.egcs_fo_dateend < value.egcs_fo_datestart) {
    context.addIssue({ code: 'custom', message: 'validation.date_range', path: ['egcs_fo_dateend'] })
  }
})

export const FundingCaseIntakeBaseSchema = z.object({
  egcs_fi_applicationid: PositivePostgresBigintIdSchema,
  egcs_fi_application: jsonObject,
  egcs_fi_fundingopportunity: PositivePostgresBigintIdSchema,
  egcs_fi_applicantrecipient: PositivePostgresBigintIdSchema
})
export const FundingCaseIntakeCreateSchema = FundingCaseIntakeBaseSchema.omit({
  egcs_fi_application: true,
  egcs_fi_applicationid: true
}).strict()
export const FundingCaseIntakeRevisionSchema = z.number().int().min(1).max(2_147_483_647)

export const FundingCaseIntakePatchSchema = FundingCaseIntakeBaseSchema.pick({
  egcs_fi_application: true
}).extend({
  expectedRevision: FundingCaseIntakeRevisionSchema,
  expectedWorkingAnswersVersion: z.hash('sha256')
}).partial()
