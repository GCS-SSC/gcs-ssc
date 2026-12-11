import { defineEventHandler, getRouterParam } from 'h3'
import { listProponentAccountReceivables } from '~~/server/utils/account-receivable-proponent'

export default defineEventHandler(async event => await listProponentAccountReceivables(
  event, getRouterParam(event, 'id') ?? ''
))
