import type { H3Event } from 'h3'
import type { Transaction } from 'kysely'
import type { Database } from '~~/shared/types/database'
import { badRequest } from '~~/server/utils/api-errors'

export const assertAgencyAddressTypeNotInUse = async (
  event: H3Event,
  trx: Transaction<Database>,
  addressTypeId: string
) => {
  const address = await trx.selectFrom('Funding_Case_Agreement_Address')
    .select('id')
    .where('egcs_fc_addresstype', '=', addressTypeId)
    .where('_deleted', '=', false)
    .executeTakeFirst()
  if (address) {
    return await badRequest(event, 'AGENCY_ADDRESS_TYPE_IN_USE', 'apiErrors.agency.address_type_in_use')
  }
}
