import { defineEventHandler, getQuery } from 'h3'
import { parseI18n } from '~~/server/utils/api-validate'
import { badRequest } from '~~/server/utils/api-errors'
import { discoverExtensionEntityTabs, EntityTabQuerySchema } from '~~/server/utils/extension-entity-tab-discovery'
import { isPositivePostgresBigintText } from '~~/shared/utils/database-id'

export default defineEventHandler(async event => {
  const rawQuery = getQuery(event)
  const rawEntityIds = [
    rawQuery.agreementId,
    rawQuery.applicantRecipientId,
    rawQuery.agencyId,
    rawQuery.claimId,
    rawQuery.monitorId,
    rawQuery.paymentId,
    rawQuery.opportunityId
  ]
  if (rawEntityIds.some(value => value !== undefined
    && (typeof value !== 'string' || !isPositivePostgresBigintText(value)))) {
    return await badRequest(event, 'INVALID_ID', 'apiErrors.request.invalid_id')
  }
  const query = await parseI18n(event, EntityTabQuerySchema, rawQuery)
  return await discoverExtensionEntityTabs(event, query)
})
