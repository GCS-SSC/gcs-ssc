import { defineEventHandler } from 'h3'
import { listCreditMemoCharts } from '~~/server/utils/account-receivable-credit-memo-lookups'

export default defineEventHandler(listCreditMemoCharts)
