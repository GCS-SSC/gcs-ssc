import { defineEventHandler, getRouterParam } from 'h3'
import { requireAuthContext } from '~~/server/auth/authorize'
import { getValidatedQueryI18n, parseI18n } from '~~/server/utils/api-validate'
import { PositivePostgresBigintIdSchema } from '~~/shared/types/schemas'
import {
  getAuthorizedTransferPaymentAgencyLookup,
  TransferPaymentAgencyLookupQuerySchema
} from '~~/server/utils/transfer-payment-agency-lookups'

export default defineEventHandler(async event => {
  await requireAuthContext(event)
  const query = await getValidatedQueryI18n(event, TransferPaymentAgencyLookupQuerySchema)
  const agencyId = await parseI18n(event, PositivePostgresBigintIdSchema, getRouterParam(event, 'id'))
  return await getAuthorizedTransferPaymentAgencyLookup(event, query, agencyId)
})
