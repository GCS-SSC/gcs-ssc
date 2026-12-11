import { defineEventHandler } from 'h3'
import { agencyClauseRoute } from '~~/server/utils/agency-clause-routes'

export default defineEventHandler(async event => await agencyClauseRoute(event, 'publish'))
