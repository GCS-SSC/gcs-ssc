import { defineEventHandler, getRouterParam } from 'h3'
import { AgreementSubmissionListQuerySchema } from '~~/shared/types/agreement-submission'
import { getValidatedQueryI18n } from '~~/server/utils/api-validate'
import { listAgreementSubmissions } from '~~/server/utils/agreement-submissions'

export default defineEventHandler(async event => {
  const query = await getValidatedQueryI18n(event, AgreementSubmissionListQuerySchema)
  return await listAgreementSubmissions(event, getRouterParam(event, 'id') ?? '', query)
})
