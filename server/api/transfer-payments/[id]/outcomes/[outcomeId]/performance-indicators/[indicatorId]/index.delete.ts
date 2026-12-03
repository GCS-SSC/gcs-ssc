import { defineEventHandler } from 'h3'
import {
  executeFreshAuthorizedTransferPaymentOutcomeIndicatorWrite,
  isTransferPaymentOutcomeIndicatorRouteContext,
  prepareTransferPaymentOutcomeIndicatorRoute
} from '~~/server/utils/transfer-payment-outcome-routes'

export default defineEventHandler(async event => {
  const db = event.context.$db
  const routeContext = await prepareTransferPaymentOutcomeIndicatorRoute(event, db, 'delete')
  if (!isTransferPaymentOutcomeIndicatorRouteContext(routeContext)) {
    return routeContext
  }

  return await executeFreshAuthorizedTransferPaymentOutcomeIndicatorWrite(
    event,
    'delete',
    routeContext,
    async trx => {
      await trx
        .updateTable('Transfer_Payment_Outcome_Performance_Indicator')
        .set({ _deleted: true })
        .where('id', '=', routeContext.indicatorId)
        .where('egcs_tp_transferpaymentoutcome', '=', routeContext.outcomeId)
        .where('_deleted', '=', false)
        .execute()
      return { success: true }
    }
  )
})
