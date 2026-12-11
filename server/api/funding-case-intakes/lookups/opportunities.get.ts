import { defineEventHandler } from 'h3'
import { listIntakeOpportunityOptions } from '~~/server/utils/funding-opportunity-queries'

export default defineEventHandler(async event => await listIntakeOpportunityOptions(event))
