import type { H3Event } from 'h3'
import { sql } from 'kysely'
import { authorizeCollectionGrants, authorizeJournalVoucherPaymentLookup } from '~~/server/auth/collection-grants'
import { getValidatedQueryI18n } from '~~/server/utils/api-validate'
import { withBusinessRecordState } from '~~/server/utils/business-record-state'
import { databaseMoneyText, parseDatabaseMoney } from '~~/server/utils/database-money'
import { journalVoucherPaymentIsFinal } from '~~/server/utils/journal-voucher-source'
import { escapeLikePattern } from '~~/server/utils/sql-like'
import { PaginationSchema, PositivePostgresBigintIdSchema } from '~~/shared/types/schemas'
import { formatMoneyText } from '~~/shared/utils/money'

const journalVoucherListQuerySchema = PaginationSchema.extend({ egcs_fc_fundingagreement: PositivePostgresBigintIdSchema.optional() })

export const listJournalVouchers = async (event: H3Event) => {
  const grants = await authorizeCollectionGrants(event, { subject: 'journal_voucher', action: 'read' })
  const { page, limit, search, egcs_fc_fundingagreement: agreementId } = await getValidatedQueryI18n(event, journalVoucherListQuerySchema)
  if (!grants.length) return { items: [], total: 0, page, limit }
  let query = event.context.$db.selectFrom('Funding_Case_Agreement_Journal_Voucher as jv')
    .innerJoin('Funding_Case_Agreement_Profile as a', 'a.id', 'jv.egcs_fc_fundingagreement')
    .innerJoin('Transfer_Payment_Stream as s', 's.id', 'a.egcs_fc_transferpaymentstream')
    .innerJoin('Transfer_Payment_Profile as p', 'p.id', 's.egcs_tp_transferpaymentprofile')
    .innerJoin('Agency_Profile as agency', 'agency.id', 'p.egcs_tp_agency')
    .where('jv._deleted', '=', false).where('a._deleted', '=', false).where('s._deleted', '=', false).where('p._deleted', '=', false)
    .where('agency._deleted', '=', false)
  if (!grants.some(grant => grant.scope.type === 'global')) {
    query = query.where(eb => eb.or(grants.flatMap(grant => {
      if (grant.scope.type === 'agency') return [eb('p.egcs_tp_agency', '=', grant.scope.agencyId)]
      if (grant.scope.type === 'program') return [eb.and([eb('p.egcs_tp_agency', '=', grant.scope.agencyId), eb('p.id', '=', grant.scope.transferPaymentId)])]
      return []
    })))
  }
  if (agreementId) query = query.where('jv.egcs_fc_fundingagreement', '=', agreementId)
  if (search) query = query.where(eb => eb.or([eb('jv.egcs_fc_agreementnumber', 'ilike', `%${escapeLikePattern(search)}%`), sql<boolean>`jv.egcs_fc_number::text ILIKE ${`%${escapeLikePattern(search)}%`}`]))
  const items = await query.selectAll('jv').orderBy('jv.id', 'desc').limit(limit).offset((page - 1) * limit).execute()
  const count = await query.select(sql<string>`count(*)::text`.as('total')).executeTakeFirstOrThrow()
  return { items: await withBusinessRecordState(event.context.$db, 'fundingcasejournalvoucher', items), total: Number(count.total), page, limit }
}

export const listJournalVoucherPaymentOptions = async (event: H3Event) => {
  const { read, create } = await authorizeJournalVoucherPaymentLookup(event)
  const { page, limit, search } = await getValidatedQueryI18n(event, PaginationSchema)
  if (!read.length || !create.length) return { items: [], total: 0, page, limit }
  let query = event.context.$db.selectFrom('Funding_Case_Agreement_Payment as payment')
    .innerJoin('Funding_Case_Agreement_Profile as a', 'a.id', 'payment.egcs_fc_fundingagreement')
    .innerJoin('Transfer_Payment_Stream as s', 's.id', 'a.egcs_fc_transferpaymentstream')
    .innerJoin('Transfer_Payment_Profile as p', 'p.id', 's.egcs_tp_transferpaymentprofile')
    .innerJoin('Agency_Profile as agency', 'agency.id', 'p.egcs_tp_agency')
    .innerJoin('Common_Status as status', 'status.id', 'payment.egcs_fc_status')
    .where('payment._deleted', '=', false).where('a._deleted', '=', false).where('s._deleted', '=', false).where('p._deleted', '=', false)
    .where('agency._deleted', '=', false)
    .where('status._deleted', '=', false).where('status.egcs_cn_terminal', '=', true)
    .where(journalVoucherPaymentIsFinal('payment'))
  for (const grants of [read, create]) {
    if (!grants.some(grant => grant.scope.type === 'global')) {
      query = query.where(eb => eb.or(grants.flatMap(grant => {
        if (grant.scope.type === 'agency') return [eb('p.egcs_tp_agency', '=', grant.scope.agencyId)]
        if (grant.scope.type === 'program') return [eb.and([eb('p.egcs_tp_agency', '=', grant.scope.agencyId), eb('p.id', '=', grant.scope.transferPaymentId)])]
        return []
      })))
    }
  }
  if (search) query = query.where('a.egcs_fc_agreementnumber', 'ilike', `%${escapeLikePattern(search)}%`)
  const rows = await query.select(['payment.id', 'a.egcs_fc_agreementnumber', 'payment.egcs_fc_currency', databaseMoneyText(sql.ref('payment.egcs_fc_paymentamount')).as('egcs_fc_amount')])
    .orderBy('payment.id', 'desc').limit(limit).offset((page - 1) * limit).execute()
  const count = await query.select(sql<string>`count(*)::text`.as('total')).executeTakeFirstOrThrow()
  return { items: rows.map(row => ({ ...row, egcs_fc_amount: parseDatabaseMoney(row.egcs_fc_amount, row.egcs_fc_currency),
    label_en: `${row.egcs_fc_agreementnumber} · ${row.id} · ${formatMoneyText(parseDatabaseMoney(row.egcs_fc_amount, row.egcs_fc_currency), 'en')}`,
    label_fr: `${row.egcs_fc_agreementnumber} · ${row.id} · ${formatMoneyText(parseDatabaseMoney(row.egcs_fc_amount, row.egcs_fc_currency), 'fr')}` })), total: Number(count.total), page, limit }
}
