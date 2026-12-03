import type { AgreementSubmissionTarget } from '~~/shared/types/agreement-submission'
import { appRouteLocations } from './route-locations'

export const agreementSubmissionLocation = (source: {
  agreementId: string
  id: string
  target: AgreementSubmissionTarget
  targetId: string | null
}) => {
  const { agreementId, id, target, targetId } = source
  if (target === 'claim' && targetId) {
    return { ...appRouteLocations.agreementClaimDetail(agreementId, targetId), query: { section: 'submission' } }
  }
  if (target === 'forecast' && targetId) {
    return { ...appRouteLocations.agreementForecastDetail(agreementId, targetId), query: { section: 'breakdown' } }
  }
  return appRouteLocations.agreementDetail(agreementId, { section: 'submissions', submission: id })
}
