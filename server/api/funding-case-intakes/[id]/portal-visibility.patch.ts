import { defineEventHandler, getRouterParam } from 'h3'
import { z } from 'zod'
import { isPositivePostgresBigintText } from '~~/shared/utils/database-id'
import { notFound, throwApiError } from '~~/server/utils/api-errors'
import { readValidatedBodyI18n } from '~~/server/utils/api-validate'
import { requireAuthContext, requireFreshAuthContext } from '~~/server/utils/authorize'
import { assertBusinessStatusMutationAllowed } from '~~/server/utils/business-status-runtime'
import { requireFundingCaseAccess } from '~~/server/utils/funding-case-access'

const Body = z.object({ visible: z.boolean() }).strict()

export default defineEventHandler(async event => {
  await requireAuthContext(event)
  const id = getRouterParam(event, 'id') ?? ''
  if (!isPositivePostgresBigintText(id)) return await notFound(event, 'FUNDING_CASE_INTAKE_NOT_FOUND', 'apiErrors.admin_common.not_found')
  const db = event.context.$db
  await requireFundingCaseAccess(event, id, 'update', db)
  const { visible } = await readValidatedBodyI18n(event, Body)
  return await db.transaction().execute(async trx => {
    const auth = await requireFreshAuthContext(event, trx)
    await requireFundingCaseAccess(event, id, 'update', trx, auth)
    const intake = await trx.selectFrom('Funding_Case_Intake_Profile')
      .select(['egcs_fi_sourcesystem', 'egcs_fi_applicationid', 'egcs_fi_portalsharedat'])
      .where('id', '=', id).executeTakeFirstOrThrow()
    if (intake.egcs_fi_sourcesystem !== null || intake.egcs_fi_applicationid !== null) {
      return await throwApiError(event, { statusCode: 409, code: 'INTAKE_PORTAL_VISIBILITY_NOT_MANUAL', key: 'funding_case_intake.portal_visibility_manual_only' })
    }
    if (visible === (intake.egcs_fi_portalsharedat !== null)) return { id, egcs_fi_portalsharedat: intake.egcs_fi_portalsharedat }
    if (visible) await assertBusinessStatusMutationAllowed(event, trx, 'fundingcaseintake', id, 'ordinary')
    return await trx.updateTable('Funding_Case_Intake_Profile')
      .set({ egcs_fi_portalsharedat: visible ? new Date() : null })
      .where('id', '=', id).where('_deleted', '=', false)
      .returning(['id', 'egcs_fi_portalsharedat']).executeTakeFirstOrThrow()
  })
})
