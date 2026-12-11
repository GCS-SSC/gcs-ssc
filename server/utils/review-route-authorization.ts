import type { H3Event } from 'h3'
import { notFound } from './api-errors'
import { authorizeReviewRuntimeAction, authorizeWorkflowOwnerRead, resolveReviewRuntimeEntityFromReview } from './review-runtime-access'

export const authorizeReviewRouteTarget = async (
  event: H3Event,
  reviewId: string,
  reviewType: 'assessment' | 'checklist',
  action: 'read_assessment' | 'save_assessment' | 'copy_previous'
) => {
  const missingCode = action === 'copy_previous'
    ? 'REVIEW_COPY_NOT_FOUND'
    : reviewType === 'assessment' ? 'ASSESSMENT_NOT_FOUND' : 'CHECKLIST_NOT_FOUND'
  const context = await resolveReviewRuntimeEntityFromReview(event.context.$db, reviewId, reviewType)
  if (!context) return await notFound(event, missingCode, 'apiErrors.admin_common.not_found')

  try {
    await authorizeReviewRuntimeAction(event, action === 'copy_previous' ? 'save_assessment' : action, context)
    if (action === 'copy_previous') await authorizeWorkflowOwnerRead(event, context)
    return context
  } catch (error: unknown) {
    if (action === 'read_assessment' && typeof error === 'object' && error !== null
      && 'statusCode' in error && Number(error.statusCode) === 403) {
      return await notFound(event, missingCode, 'apiErrors.admin_common.not_found')
    }
    throw error
  }
}
