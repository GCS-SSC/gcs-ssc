import { z } from 'zod'
import type { Entity_Type } from '../database'
import { isPositivePostgresBigintText } from '../../utils/database-id'
import {
  CORE_ASSIGNABLE_ENTITY_TYPE_ENUM,
  CORE_COMPLETION_ENTITY_TYPE_ENUM,
  CORE_DIRECT_REVIEW_ENTITY_TYPE_ENUM,
  CORE_LIFECYCLE_ENTITY_TYPE_ENUM
} from '../../constants/entity-registry'

export type WithId<T> = T & { id: string }

export const OptionalShortDescriptionSchema = z.string().trim()
  .max(255, { error: 'validation.max_length' })
  .refine(value => !value.includes('\u0000'), { error: 'validation.invalid_text_character' })
  .nullable().optional()

export const RequiredStringId = () =>
  z.preprocess(
    value => {
      if (value === undefined || value === null) {
        return value
      }

      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') {
        return String(value)
      }

      return value
    },
    z.string({ error: 'validation.required' }).min(1, { error: 'validation.required' })
  ).meta({ formRequired: true })

export const PositivePostgresBigintIdSchema = z.preprocess(
  value => {
    if (typeof value === 'string') return value
    if (typeof value === 'bigint') return String(value)
    if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value)
    return value
  },
  z.string({ error: 'validation.required' })
    .min(1, { error: 'validation.required' })
    .refine(isPositivePostgresBigintText, { error: 'validation.invalid_selection' })
).meta({ formRequired: true })

export const EntityTypeIdentitySchema = z.string({ error: 'validation.required' })
  .regex(/^[a-z][a-z0-9-]{0,62}(?::[a-z][a-z0-9-]{0,62})?$/, { error: 'validation.invalid_selection' })
  .transform(value => value as Entity_Type).meta({ formRequired: true })

export const validateCoreOrExtensionEntityTarget = (
  target: { entityType: Entity_Type, entityId: string },
  ctx: z.RefinementCtx
) => {
  if (!target.entityType.includes(':') && !isPositivePostgresBigintText(target.entityId)) {
    ctx.addIssue({ code: 'custom', message: 'validation.invalid_selection', path: ['entityId'] })
  }
}

export const CoreOrExtensionEntityTargetSchema = z.object({
  entityType: EntityTypeIdentitySchema,
  entityId: RequiredStringId()
}).superRefine(validateCoreOrExtensionEntityTarget)

const createRestrictedEntityTypeIdentitySchema = (
  coreTypes: readonly string[],
  requiredError: string = 'validation.required'
) => z.string({ error: requiredError })
  .regex(/^[a-z][a-z0-9-]{0,62}(?::[a-z][a-z0-9-]{0,62})?$/, { error: 'validation.invalid_selection' })
  .refine(value => value.includes(':') || coreTypes.includes(value), { error: 'validation.invalid_selection' })
  .transform(value => value as Entity_Type).meta({ formRequired: true })

export const createWorkflowTargetEntityTypeIdentitySchema = (requiredError?: string) =>
  createRestrictedEntityTypeIdentitySchema(CORE_LIFECYCLE_ENTITY_TYPE_ENUM, requiredError)
export const WorkflowTargetEntityTypeIdentitySchema = createWorkflowTargetEntityTypeIdentitySchema()

export const CompletionTargetEntityTypeIdentitySchema = createRestrictedEntityTypeIdentitySchema(
  CORE_COMPLETION_ENTITY_TYPE_ENUM
)

export const DirectReviewEntityTypeIdentitySchema = EntityTypeIdentitySchema.refine(
  value => value.includes(':') || (CORE_DIRECT_REVIEW_ENTITY_TYPE_ENUM as readonly string[]).includes(value),
  { error: 'validation.invalid_selection' }
)

export const AssignableEntityTypeIdentitySchema = EntityTypeIdentitySchema.refine(
  value => value.includes(':') || (CORE_ASSIGNABLE_ENTITY_TYPE_ENUM as readonly string[]).includes(value),
  { error: 'validation.invalid_selection' }
)

export const OptionalNullableTrimmedString = (emptyValue: '' | null = null) => z.preprocess(
  value => {
    if (value === undefined) {
      return undefined
    }

    if (value === null) {
      return null
    }

    const nextValue = String(value).trim()
    return nextValue === '' ? emptyValue : nextValue
  },
  z.union([z.string(), z.null()]).optional()
).meta({ formRequired: false })

export const PaginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().refine(value => !value.includes('\u0000'), { error: 'validation.invalid_text_character' }).optional(),
  status: z.string().optional()
})

export const EnFrLabelSchema = z.object({
  en: z.string(),
  fr: z.string()
})

export type EnFrLabel = z.infer<typeof EnFrLabelSchema>
