import { defineEventHandler } from 'h3'
import { listCreditMemoReceivables } from '~~/server/utils/account-receivable-credit-memo-lookups'

export default defineEventHandler(listCreditMemoReceivables)
