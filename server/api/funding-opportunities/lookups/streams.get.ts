import { defineEventHandler } from 'h3'
import { listOpportunityStreamOptions } from '~~/server/utils/funding-opportunity-queries'

export default defineEventHandler(async event => await listOpportunityStreamOptions(event))
