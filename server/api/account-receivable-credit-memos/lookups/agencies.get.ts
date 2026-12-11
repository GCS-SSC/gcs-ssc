import { defineEventHandler } from 'h3'
import { listProponentCreditMemoAgencyLookup } from '~~/server/utils/account-receivable-proponent'

export default defineEventHandler(listProponentCreditMemoAgencyLookup)
