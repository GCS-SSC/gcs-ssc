import { defineEventHandler, getRouterParam } from 'h3'
import { listProponentCreditMemos } from '~~/server/utils/account-receivable-proponent'

export default defineEventHandler(async event => await listProponentCreditMemos(
  event, getRouterParam(event, 'id') ?? ''
))
