import { defineEventHandler, getRouterParam } from 'h3'
import { listProponentAccountBalances } from '~~/server/utils/account-receivable-proponent'

export default defineEventHandler(async event => await listProponentAccountBalances(event, getRouterParam(event, 'id') ?? ''))
