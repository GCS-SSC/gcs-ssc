import { defineEventHandler, getQuery } from 'h3'
import { z } from 'zod'
import { parseI18n } from '~~/server/utils/api-validate'
import { requireAuthContext } from '~~/server/auth/authorize'
import { discoverExtensionPaymentAmountCalculators } from '~~/server/utils/extension-agreement-operation-routes'
import { isPositivePostgresBigintText } from '~~/shared/utils/database-id'

const PaymentAmountCalculatorsQuerySchema = z.object({
  operation: z.literal('agreement.payments.create'),
  agreementId: z.string().optional()
})

export default defineEventHandler(async event => {
  await requireAuthContext(event)
  const rawQuery = getQuery(event)
  if (rawQuery.agreementId !== undefined
    && (typeof rawQuery.agreementId !== 'string' || !isPositivePostgresBigintText(rawQuery.agreementId))) {
    return await badRequest(event, 'INVALID_ID', 'apiErrors.request.invalid_id')
  }
  const query = await parseI18n(event, PaymentAmountCalculatorsQuerySchema, rawQuery)
  return await discoverExtensionPaymentAmountCalculators(event, query)
})
