import { defineEventHandler } from 'h3'
import { listJournalVoucherPaymentOptions } from '~~/server/utils/journal-voucher-queries'

export default defineEventHandler(async event => await listJournalVoucherPaymentOptions(event))
