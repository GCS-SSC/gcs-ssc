import type { ReviewSchemaContentSource } from './review-schema-versioning'
import { getReviewSchemaEffectiveContent } from './review-schema-versioning'
import type { ZodIssue } from 'zod'
import type { AssessmentDefinition, ScoringMatrixItem } from '~~/shared/types/schemas/assessment/assessment'
import {
  AssessmentDefinitionSchema,
  AssessmentScoringMatrixSchema
} from '~~/shared/types/schemas/assessment/assessment'

export type AssessmentRuntimeSchema = AssessmentDefinition & {
  scoringMatrix: ScoringMatrixItem[]
}

export class InvalidPersistedAssessmentDefinitionError extends Error {
  readonly issues: ZodIssue[]

  constructor(issues: ZodIssue[]) {
    super('Persisted assessment definition is invalid')
    this.name = 'InvalidPersistedAssessmentDefinitionError'
    this.issues = issues
  }
}

const emptyAssessmentDefinition = (): AssessmentDefinition => ({
  sections: [],
  sectionMatrix: [],
  outcomes: []
})

const isEmptyRecord = (value: unknown): boolean => (
  typeof value === 'object'
  && value !== null
  && !Array.isArray(value)
  && Object.keys(value).length === 0
)

const isUnauthoredAssessmentDefinition = (value: unknown): boolean => {
  if (value === null || isEmptyRecord(value)) {
    return true
  }

  if (typeof value !== 'object' || Array.isArray(value)) {
    return false
  }

  return false
}

const parseAssessmentDefinition = (value: unknown): AssessmentDefinition => {
  if (isUnauthoredAssessmentDefinition(value)) {
    return emptyAssessmentDefinition()
  }

  const result = AssessmentDefinitionSchema.safeParse(value)
  if (!result.success) throw new InvalidPersistedAssessmentDefinitionError(result.error.issues)
  return result.data
}

const parseScoringMatrix = (value: unknown): ScoringMatrixItem[] => {
  if (value === null || value === undefined || isEmptyRecord(value)) {
    return []
  }

  const result = AssessmentScoringMatrixSchema.safeParse(value)
  if (!result.success) throw new InvalidPersistedAssessmentDefinitionError(result.error.issues)
  return result.data
}

export const normalizeAssessmentRuntimeSchema = (schemaContentSource: ReviewSchemaContentSource): AssessmentRuntimeSchema => {
  const effectiveContent = getReviewSchemaEffectiveContent(schemaContentSource)
  const definition = parseAssessmentDefinition(effectiveContent.assessmentSchema)

  return {
    ...definition,
    scoringMatrix: parseScoringMatrix(effectiveContent.scoringMatrix)
  }
}
