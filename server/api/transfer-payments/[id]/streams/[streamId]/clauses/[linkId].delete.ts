import { defineEventHandler } from 'h3'
import { streamClauseRoute } from '~~/server/utils/stream-clause-routes'

export default defineEventHandler(async event => await streamClauseRoute(event, 'delete'))
