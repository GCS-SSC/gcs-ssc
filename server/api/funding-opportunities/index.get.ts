import { defineEventHandler } from 'h3'
import { listFundingOpportunities } from '~~/server/utils/funding-opportunity-queries'

export default defineEventHandler(async event => await listFundingOpportunities(event))
