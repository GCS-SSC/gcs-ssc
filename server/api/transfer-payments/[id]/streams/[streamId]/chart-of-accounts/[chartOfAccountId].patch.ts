import { defineEventHandler, getRouterParam } from 'h3'
import { authorize } from '~~/server/auth/authorize'
import { badRequest, notFound } from '~~/server/utils/api-errors'
import {
  isTransferPaymentStreamSetupPatchRouteContext,
  prepareTransferPaymentStreamSetupPatchRoute,
  requireTransferPaymentStreamChartOfAccountLink
} from '~~/server/utils/transfer-payment-stream-setup-routes'
import { authorizeTransferPaymentStreamResource, createTransferPaymentScopedAuthorizeHandler } from '~~/server/utils/transfer-payment-route-authorization'

export default defineEventHandler(async event => {
  const db = event.context.$db
  const preliminaryProfileId = getRouterParam(event, 'id')
  const preliminaryStreamId = getRouterParam(event, 'streamId')
  if (preliminaryProfileId && preliminaryStreamId) {
    const access = await authorizeTransferPaymentStreamResource(event, 'update', preliminaryProfileId, preliminaryStreamId)
    if (!access) return await notFound(event, 'TRANSFER_PAYMENT_STREAM_NOT_FOUND', 'apiErrors.transfer_payment.stream_not_found')
  }

  const routeContext = await prepareTransferPaymentStreamSetupPatchRoute(event, db, { childParam: 'chartOfAccountId' })
  if (!isTransferPaymentStreamSetupPatchRouteContext(routeContext)) return routeContext

  await requireTransferPaymentStreamChartOfAccountLink(event, db, routeContext)

  await authorize(event, 'transfer_payment', 'update', createTransferPaymentScopedAuthorizeHandler('update', routeContext.streamContext.scope, db))
  return await badRequest(event, 'TRANSFER_PAYMENT_CATALOG_LINK_IMMUTABLE', 'apiErrors.transfer_payment.catalog_link_immutable')
})
