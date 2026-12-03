import { defineEventHandler, getRouterParam } from 'h3'
import { AgencyProfilePatchSchema } from '~~/shared/types/schemas'
import { isPositivePostgresBigintText } from '~~/shared/utils/database-id'
import type { Updateable } from 'kysely'
import type { AgencyProfileTable } from '~~/shared/types/database'
import { authorize } from '~~/server/utils/authorize'
import { withActiveAgencyMutationTransaction } from '~~/server/utils/agency-auth'
import { throwIfAgencyUniqueConstraintError } from '~~/server/utils/agency-unique-constraint-errors'

export default defineEventHandler(async event => {
  const id = getRouterParam(event, 'agencyId')
  if (!id) {
    return await badRequest(event, 'MISSING_ID', 'apiErrors.request.missing_id')
  }
  if (!isPositivePostgresBigintText(id)) {
    return await notFound(event, 'AGENCY_NOT_FOUND', 'apiErrors.agency.not_found')
  }
  await authorize(event, 'agency', 'update', { type: 'agency', agencyId: id })
  const validated = await readValidatedBodyI18n(event, AgencyProfilePatchSchema)

  let result
  try {
    result = await withActiveAgencyMutationTransaction(event, id, async trx => {
      if (validated.egcs_ay_gwcoanumber !== undefined) {
        const current = await trx.selectFrom('Agency_Profile')
          .select('egcs_ay_gwcoanumber').where('id', '=', id).executeTakeFirstOrThrow()
        if (String(current.egcs_ay_gwcoanumber) !== validated.egcs_ay_gwcoanumber) {
          const selected = await trx.selectFrom('Common_GWCOA').select('id')
            .where('egcs_cn_number', '=', Number(validated.egcs_ay_gwcoanumber))
            .where('_deleted', '=', false).forShare().executeTakeFirst()
          if (!selected) {
            return await badRequest(event, 'AGENCY_INVALID_GWCOA_NUMBER', 'apiErrors.agency.invalid_gwcoa_number')
          }
        }
      }
      return await trx
        .updateTable('Agency_Profile')
        .set(validated as Updateable<AgencyProfileTable>)
        .where('id', '=', id)
        .where('_deleted', '=', false)
        .returningAll()
        .executeTakeFirst()
    })
  } catch (error: unknown) {
    await throwIfAgencyUniqueConstraintError(event, error)
    throw error
  }

  if (!result) {
    return await notFound(event, 'AGENCY_NOT_FOUND', 'apiErrors.agency.not_found')
  }

  return result
})
