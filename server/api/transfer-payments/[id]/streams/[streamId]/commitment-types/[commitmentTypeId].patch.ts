import { defineEventHandler, getRouterParam } from 'h3'
import { authorize } from '~~/server/auth/authorize'
import { badRequest, notFound } from '~~/server/utils/api-errors'
import { authorizeTransferPaymentStreamResource, createTransferPaymentScopedAuthorizeHandler } from '~~/server/utils/transfer-payment-route-authorization'
import {
  isTransferPaymentStreamSetupPatchRouteContext,
  prepareTransferPaymentStreamSetupPatchRoute,
  requireTransferPaymentStreamCommitmentTypeLink
} from '~~/server/utils/transfer-payment-stream-setup-routes'

export default defineEventHandler(async event => {
  const db = event.context.$db
  const profileId = getRouterParam(event, 'id')
  const streamId = getRouterParam(event, 'streamId')
  if (profileId && streamId && !await authorizeTransferPaymentStreamResource(event, 'update', profileId, streamId)) {
    return await notFound(event, 'TRANSFER_PAYMENT_STREAM_NOT_FOUND', 'apiErrors.transfer_payment.stream_not_found')
  }
  const context = await prepareTransferPaymentStreamSetupPatchRoute(event, db, { childParam: 'commitmentTypeId' })
  if (!isTransferPaymentStreamSetupPatchRouteContext(context)) return context
  await requireTransferPaymentStreamCommitmentTypeLink(event, db, context)
  await authorize(event, 'transfer_payment', 'update', createTransferPaymentScopedAuthorizeHandler('update', context.streamContext.scope, db))
  return await badRequest(event, 'TRANSFER_PAYMENT_CATALOG_LINK_IMMUTABLE', 'apiErrors.transfer_payment.catalog_link_immutable')
})
