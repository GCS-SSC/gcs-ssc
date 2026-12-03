import { defineEventHandler } from 'h3'
import { TransferPaymentPerformanceIndicatorSchema } from '~~/shared/types/schemas'
import { throwIfTransferPaymentUniqueConstraintError } from '~~/server/utils/transfer-payment-unique-constraint-errors'
import { badRequest } from '~~/server/utils/api-errors'
import {
  executeFreshAuthorizedTransferPaymentOutcomeIndicatorWrite,
  isTransferPaymentOutcomeIndicatorRouteContext,
  prepareTransferPaymentOutcomeIndicatorRoute
} from '~~/server/utils/transfer-payment-outcome-routes'

export default defineEventHandler(async event => {
  const db = event.context.$db
  const routeContext = await prepareTransferPaymentOutcomeIndicatorRoute(event, db, 'update')
  if (!isTransferPaymentOutcomeIndicatorRouteContext(routeContext)) {
    return routeContext
  }

  const validated = await readValidatedBodyI18n(event, TransferPaymentPerformanceIndicatorSchema.partial())
  if (Object.keys(validated).length === 0) {
    return await badRequest(event, 'NO_UPDATABLE_FIELDS', 'apiErrors.request.no_updatable_fields')
  }
  try {
    return await executeFreshAuthorizedTransferPaymentOutcomeIndicatorWrite(
      event,
      'update',
      routeContext,
      async trx => await trx
        .updateTable('Transfer_Payment_Outcome_Performance_Indicator')
        .set(validated)
        .where('id', '=', routeContext.indicatorId)
        .where('egcs_tp_transferpaymentoutcome', '=', routeContext.outcomeId)
        .where('_deleted', '=', false)
        .returningAll()
        .executeTakeFirstOrThrow()
    )
  } catch (error) {
    return await throwIfTransferPaymentUniqueConstraintError(event, error)
  }
})
