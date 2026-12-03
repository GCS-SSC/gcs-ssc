import { defineEventHandler } from 'h3'
import { IntakeRequestCreateSchema } from '~~/shared/types/schemas/agreement-requests'
import { authorizeIntakeRequests, saveAgreementRequest } from '~~/server/utils/agreement-requests'
import { readAgreementRequestMultipart } from '~~/server/utils/agreement-request-files'

export default defineEventHandler(async event => {
  const prepared = await authorizeIntakeRequests(event, 'update')
  const { input, files } = await readAgreementRequestMultipart(event, IntakeRequestCreateSchema)
  return await saveAgreementRequest(event, prepared, { kind: 'start', input }, files)
})
