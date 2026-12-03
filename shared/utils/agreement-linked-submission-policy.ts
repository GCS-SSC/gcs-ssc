import type { AgreementSubmissionState } from '../types/agreement-submission'
import { agreementSubmissionReviewTransitions } from './agreement-submission-transitions'

export const allowsLinkedSubmissionAction = (
  state: AgreementSubmissionState | null,
  action: 'edit' | 'lifecycle' | 'withdraw_return'
): boolean => {
  if (action === 'withdraw_return') return state === agreementSubmissionReviewTransitions.withdraw_return.from
  return state === null || state === 'accepted' || (action === 'edit' && state === 'reviewing')
}
