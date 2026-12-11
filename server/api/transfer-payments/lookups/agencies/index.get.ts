import { defineEventHandler } from 'h3'
import { requireAuthContext } from '~~/server/auth/authorize'
import { getValidatedQueryI18n } from '~~/server/utils/api-validate'
import {
  listAuthorizedTransferPaymentAgencyLookups,
  TransferPaymentAgencyLookupListQuerySchema
} from '~~/server/utils/transfer-payment-agency-lookups'

export default defineEventHandler(async event => {
  await requireAuthContext(event)
  const query = await getValidatedQueryI18n(event, TransferPaymentAgencyLookupListQuerySchema)
  return await listAuthorizedTransferPaymentAgencyLookups(event, query)
})
