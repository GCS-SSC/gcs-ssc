import { defineEventHandler } from 'h3'
import { listJournalVouchers } from '~~/server/utils/journal-voucher-queries'

export default defineEventHandler(async event => await listJournalVouchers(event))
