export interface AgreementMonitorResourceSaveRequest {
  url: string
  method: 'PATCH' | 'POST'
}

export type AgreementMonitorResourcePath =
  | 'monitor-planning'
  | 'monitor-items'
  | 'monitor-findings'
  | 'monitor-followups'
  | 'monitor-followup-updates'
  | 'monitor-promising-practices'

export const buildAgreementMonitorResourceSaveRequest = (
  agreementId: string,
  path: AgreementMonitorResourcePath,
  resourceId?: string | number
): AgreementMonitorResourceSaveRequest => {
  const hasResourceId = resourceId !== undefined && resourceId !== null

  return {
    url: hasResourceId ? `/api/agreements/${agreementId}/${path}/${resourceId}` : `/api/agreements/${agreementId}/${path}`,
    method: hasResourceId ? 'PATCH' : 'POST'
  }
}
