import { defineEventHandler } from 'h3'
import { JournalVoucherCreateSchema } from '~~/shared/types/schemas/journal-voucher'
import { readValidatedBodyI18n } from '~~/server/utils/api-validate'
import { createJournalVoucher } from '~~/server/utils/journal-voucher'

export default defineEventHandler(async event => {
  return await createJournalVoucher(event, await readValidatedBodyI18n(event, JournalVoucherCreateSchema))
})
