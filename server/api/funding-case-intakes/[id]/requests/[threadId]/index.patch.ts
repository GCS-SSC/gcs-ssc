import { defineEventHandler } from 'h3'
import { IntakeRequestThreadEditSchema } from '~~/shared/types/schemas/agreement-requests'
import { authorizeIntakeRequests, requireAgreementRequestId, updateAgreementRequestThread } from '~~/server/utils/agreement-requests'
import { readValidatedBodyI18n } from '~~/server/utils/api-validate'

export default defineEventHandler(async event => {
  const prepared = await authorizeIntakeRequests(event, 'update')
  const threadId = await requireAgreementRequestId(event, 'threadId')
  const input = await readValidatedBodyI18n(event, IntakeRequestThreadEditSchema)
  return await updateAgreementRequestThread(event, prepared, threadId, input)
})
