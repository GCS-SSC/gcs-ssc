import { defineEventHandler, getRouterParam } from 'h3'
import { z } from 'zod'
import { FundingCaseIntakeRevisionSchema } from '~~/shared/types/schemas/funding-opportunity-intake'
import { forbidden, notFound, throwApiError } from '~~/server/utils/api-errors'
import { readValidatedBodyI18n } from '~~/server/utils/api-validate'
import { requireAuthContext, requireFreshAuthContext } from '~~/server/utils/authorize'
import { assertBusinessStatusMutationAllowed, lockAgencyDraftStatus } from '~~/server/utils/business-status-runtime'
import { resolveAssignmentCommonUserId } from '~~/server/utils/entity-assignment'
import { requireFundingCaseAccess } from '~~/server/utils/funding-case-access'

const Body = z.object({
  expectedRevision: FundingCaseIntakeRevisionSchema,
  reason: z.string().trim().min(1).max(4000)
}).strict()

export default defineEventHandler(async event => {
  await requireAuthContext(event)
  const id = getRouterParam(event, 'id')
  if (!id) return await notFound(event, 'FUNDING_CASE_INTAKE_NOT_FOUND', 'apiErrors.admin_common.not_found')
  const db = event.context.$db
  await requireFundingCaseAccess(event, id, 'update', db)
  const body = await readValidatedBodyI18n(event, Body)
  return await db.transaction().execute(async trx => {
    const auth = await requireFreshAuthContext(event, trx)
    const scope = await requireFundingCaseAccess(event, id, 'update', trx, auth)
    await assertBusinessStatusMutationAllowed(event, trx, 'fundingcaseintake', id, 'engine')
    const intake = await trx.selectFrom('Funding_Case_Intake_Profile as intake')
      .innerJoin('Common_Status as status', 'status.id', 'intake.egcs_fi_status')
      .select(['intake.egcs_fi_status', 'intake.egcs_fi_submissionrevision', 'intake.egcs_fi_return', 'status.egcs_cn_isintakesubmitted'])
      .where('intake.id', '=', id).where('intake._deleted', '=', false).executeTakeFirstOrThrow()
    const actorId = await resolveAssignmentCommonUserId(trx, auth.userId)
    if (!actorId) return await forbidden(event)
    if (intake.egcs_fi_submissionrevision === body.expectedRevision
      && intake.egcs_fi_return?.actorId === actorId && intake.egcs_fi_return.reason === body.reason) {
      return { id, egcs_fi_status: intake.egcs_fi_status, egcs_fi_return: intake.egcs_fi_return }
    }
    if (intake.egcs_fi_submissionrevision !== body.expectedRevision || !intake.egcs_cn_isintakesubmitted || intake.egcs_fi_return) {
      return await throwApiError(event, { statusCode: 409, code: 'INTAKE_REVISION_CONFLICT', key: 'apiErrors.request.invalid_status' })
    }
    const draftStatusId = await lockAgencyDraftStatus(trx, scope.agencyId)
    const evidence = { revision: body.expectedRevision, reason: body.reason, actorId, returnedAt: new Date().toISOString() }
    await trx.updateTable('Funding_Case_Intake_Profile')
      .set({ egcs_fi_status: draftStatusId, egcs_fi_return: evidence }).where('id', '=', id).execute()
    return { id, egcs_fi_status: draftStatusId, egcs_fi_return: evidence }
  })
})
