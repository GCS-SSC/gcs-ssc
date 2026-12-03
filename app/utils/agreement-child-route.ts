export const isAgreementChildRoute = (route: {
  name?: string | symbol | null
  params: Record<string, unknown>
}): boolean => {
  if (['extensionKey', 'tabId', 'recordId'].every(key => typeof route.params[key] === 'string')) return true
  const independentIds = ['commitmentId', 'paymentId', 'forecastId', 'monitorId', 'claimId', 'amendmentId', 'closeoutId', 'correctionId', 'accountReceivableId', 'creditMemoId']
  if (independentIds.some(key => typeof route.params[key] === 'string')) return true
  return typeof route.name === 'string' && /^agreements-id-(?:corrections|account-receivables)(?:-index)?(?:___[a-z]+)?$/.test(route.name)
}
