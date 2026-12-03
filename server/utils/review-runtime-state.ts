import { RUNTIME_TERMINAL_STATES, type RuntimeState } from '~~/shared/constants/system-lifecycle'
import { badRequest } from '~~/server/utils/api-errors'

export const isTerminalReviewSetStatus = (status: string | null | undefined): boolean => {
  if (!status) {
    return false
  }

  return RUNTIME_TERMINAL_STATES.has(status as RuntimeState)
}

export const isReviewLockedStatus = (
  status: string | null | undefined,
  reviewSetStatus?: string | null | undefined
): boolean => (
  status !== 'active'
  || isTerminalReviewSetStatus(reviewSetStatus)
)

export const assertReviewNotLocked = async (
  event: Parameters<typeof badRequest>[0],
  status: string | null | undefined,
  reviewSetStatus?: string | null | undefined
): Promise<void> => {
  if (!isReviewLockedStatus(status, reviewSetStatus)) {
    return
  }

  await badRequest(event, 'REVIEW_LOCKED', 'apiErrors.request.review_locked')
}
