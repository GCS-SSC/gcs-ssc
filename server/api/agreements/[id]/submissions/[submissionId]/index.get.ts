import { defineEventHandler, getRouterParam } from 'h3'
import { getAgreementSubmission } from '~~/server/utils/agreement-submissions'

export default defineEventHandler(async event =>
  await getAgreementSubmission(event, getRouterParam(event, 'id') ?? '', getRouterParam(event, 'submissionId') ?? '')
)
