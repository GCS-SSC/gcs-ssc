import { defineEventHandler } from 'h3'
import { agencyReviewClauseRuleRoute } from '~~/server/utils/agency-review-clause-rules'

export default defineEventHandler(async event => await agencyReviewClauseRuleRoute(event, 'disable'))
