import { defineEventHandler, getRouterParam } from 'h3'
import { sql } from 'kysely'
import { FundingCaseIntakePatchSchema } from '~~/shared/types/schemas'
import { readValidatedBodyI18n } from '~~/server/utils/api-validate'
import { requireAuthContext, requireFreshAuthContext } from '~~/server/utils/authorize'
import { requireFundingCaseAccess } from '~~/server/utils/funding-case-access'
import { assertBusinessStatusMutationAllowed } from '~~/server/utils/business-status-runtime'
import { notFound, throwApiError } from '~~/server/utils/api-errors'
import { hasOnlyIntakeAnswerChanges } from '~~/server/utils/funding-case-working-answers'

export default defineEventHandler(async event => {
  await requireAuthContext(event)
  const id = getRouterParam(event, 'id')
  if (!id) return await notFound(event, 'FUNDING_CASE_INTAKE_NOT_FOUND', 'apiErrors.admin_common.not_found')
  const requested = await readValidatedBodyI18n(event, FundingCaseIntakePatchSchema)
  const db = event.context.$db
  await requireFundingCaseAccess(event, id, 'update', db)
  return await db.transaction().execute(async trx => {
    const auth = await requireFreshAuthContext(event, trx)
    await requireFundingCaseAccess(event, id, 'update', trx, auth)
    await assertBusinessStatusMutationAllowed(event, trx, 'fundingcaseintake', id, 'ordinary')
    const { workingAnswersVersion, ...intake } = await trx.selectFrom('Funding_Case_Intake_Profile').selectAll()
      .select(sql<string>`encode(sha256(convert_to("egcs_fi_application"::text, 'UTF8')), 'hex')`.as('workingAnswersVersion'))
      .where('id', '=', id).executeTakeFirstOrThrow()
    const proposed = requested.egcs_fi_application
    if (!proposed) return intake
    if (intake.egcs_fi_submissionrevision !== null && intake.egcs_fi_submissionrevision !== requested.expectedRevision) {
      return await throwApiError(event, { statusCode: 409, code: 'INTAKE_REVISION_CONFLICT', key: 'apiErrors.request.invalid_status' })
    }
    if (intake.egcs_fi_sourcesystem !== null) {
      if (requested.expectedWorkingAnswersVersion !== workingAnswersVersion) {
        return await throwApiError(event, { statusCode: 409, code: 'INTAKE_WORKING_ANSWERS_CONFLICT', key: 'submitted_application.stale' })
      }
      const receipt = intake.egcs_fi_submissionhistory[String(intake.egcs_fi_submissionrevision)]
      const pinned = intake.egcs_fi_submissionrevision === null
        ? intake.egcs_fi_sourceexport
        : (receipt && typeof receipt === 'object' && !Array.isArray(receipt) ? receipt.application : undefined)
      if (!hasOnlyIntakeAnswerChanges(pinned, proposed)) {
        return await throwApiError(event, { statusCode: 400, code: 'INTAKE_ANSWERS_ONLY', key: 'apiErrors.request.invalid' })
      }
    }
    return await trx.updateTable('Funding_Case_Intake_Profile')
      .set({ egcs_fi_application: proposed })
      .where('id', '=', id).where('_deleted', '=', false).returningAll().executeTakeFirstOrThrow()
  })
})
