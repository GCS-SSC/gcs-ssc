import { defineEventHandler } from 'h3'
import { listFundingCaseIntakes } from '~~/server/utils/funding-opportunity-queries'

export default defineEventHandler(async event => await listFundingCaseIntakes(event))
