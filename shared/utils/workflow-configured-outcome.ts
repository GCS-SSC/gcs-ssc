import type { Recommendation_Outcome } from '../types/database'

export const isConfiguredNegativeReview = (input: {
  failOnChecklistFailure: boolean
  checklistResult: string | null
  failureThreshold: number | null
  score: number | null
}): boolean => (input.failOnChecklistFailure && input.checklistResult === 'fail')
  || (input.failureThreshold !== null && input.score !== null && input.score < input.failureThreshold)

export const isConfiguredNegativeRecommendation = (outcome: Recommendation_Outcome | null | undefined, failOnNotRecommended: boolean): boolean =>
  outcome === 'not_recommended' && failOnNotRecommended
