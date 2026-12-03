import type { Kysely, Transaction } from 'kysely'
import type { GcsExtensionAgreementFinancials } from '@gcs-ssc/extensions/server'
import { createGcsExtensionUserError } from '@gcs-ssc/extensions/server'
import type { Currency_Codes, Database } from '~~/shared/types/database'
import { isPositivePostgresBigintText } from '~~/shared/utils/database-id'
import { getAgreementCommitmentPaymentCapacity, getCommitmentLinePaymentCoverage, validateAgreementPaymentAllocations } from './agreement-commitment-line-balance'
import { readEffectiveAccountReceivableClaimRecoveries, getAgreementPaidAccountingProjection, getAgreementRecordedPaidToDate } from './agreement-accounting-projection'
import { resolveAgreementCurrency } from './agreement-currency'
import { getAgreementCostAllocationContext } from './agreement-cost-allocation-context'
import { getAgreementPaymentCalculation } from './agreement-payment-calculation'

export const createExtensionAgreementFinancials = (
  db: Kysely<Database> | Transaction<Database>,
  agreementId: string,
  beforeRead?: (readDb: Kysely<Database> | Transaction<Database>) => Promise<void>
): GcsExtensionAgreementFinancials => {
  const prepareRead = async (excludePaymentId?: string, requestedCurrency?: string, readDb = db): Promise<Currency_Codes> => {
    await beforeRead?.(readDb)
    const currency = await resolveAgreementCurrency(readDb, agreementId)
    if (!currency) throw new Error('The bound Agreement is unavailable.')
    if (requestedCurrency !== undefined && requestedCurrency !== currency) {
      const message = {
        en: 'The selected currency must match the bound Agreement currency.',
        fr: 'La devise sélectionnée doit correspondre à celle de l’entente liée.'
      }
      throw createGcsExtensionUserError({
        code: 'AGREEMENT_CURRENCY_MISMATCH',
        message,
        details: [{ path: 'egcs_fc_currency', message }]
      })
    }
    if (excludePaymentId) {
      const payment = await readDb.selectFrom('Funding_Case_Agreement_Payment as excludedPayment')
        .innerJoin('Funding_Case_Agreement_Commitment as excludedCommitment',
          'excludedCommitment.id', 'excludedPayment.egcs_fc_fundingagreementcommitment')
        .select('excludedPayment.id').where('excludedPayment.id', '=', excludePaymentId)
        .where('excludedCommitment.egcs_fc_fundingagreement', '=', agreementId)
        .where('excludedPayment._deleted', '=', false).where('excludedCommitment._deleted', '=', false).executeTakeFirst()
      if (!payment) throw new Error('The excluded Payment must belong to the bound Agreement.')
    }
    return currency
  }
  const financials: GcsExtensionAgreementFinancials = {
    getCostAllocationContext: async (input = {}) => {
      if (input.transaction && !input.transaction.isTransaction) throw new Error('Cost allocation requires a host transaction.')
      const readDb = input.transaction as Transaction<Database> | undefined ?? db
      const currency = await prepareRead(undefined, undefined, readDb)
      return await getAgreementCostAllocationContext(readDb, agreementId, currency)
    },
    getPaymentCalculation: async input => {
      const currency = await prepareRead(input.excludePaymentId, input.currency)
      if (![input.fiscalYearId, input.commitmentTypeId].every(isPositivePostgresBigintText)) {
        throw new Error('Payment calculation requires positive bigint string identifiers.')
      }
      return await getAgreementPaymentCalculation(db, agreementId, { ...input, currency }, financials)
    },
    getRecordedPaidToDate: async input => {
      const currency = await prepareRead(input.excludePaymentId, input.currency)
      if (!isPositivePostgresBigintText(input.fiscalYearId)) throw new Error('Fiscal year requires a positive bigint identifier')
      return await getAgreementRecordedPaidToDate(db, agreementId, { ...input, currency })
    },
    getClaimRecoveryProjection: async () => {
      const currency = await prepareRead()
      const entries = await readEffectiveAccountReceivableClaimRecoveries(db, agreementId, { currency })
      return { agreementId, entries: entries.map(row => ({ claimLineId: row.claimLineId === null ? null : String(row.claimLineId),
        fiscalYearOrder: String(row.fiscalYearOrder), month: row.periodEnd, currency: row.currency, amount: row.amount })) }
    },
    getPaidAccountingProjection: async (input = {}) => {
      const currency = await prepareRead(input.excludePaymentId)
      return await getAgreementPaidAccountingProjection(db, agreementId, { ...input, currency })
    },
    getCommitmentLinePaymentCoverage: async input => {
      const currency = await prepareRead(input.excludePaymentId, input.currency)
      const line = await db.selectFrom('Funding_Case_Agreement_Commitment_Line').select('id')
        .where('id', '=', input.commitmentLineId).where('egcs_fc_fundingagreement', '=', agreementId)
        .where('_deleted', '=', false).executeTakeFirst()
      if (!line) throw new Error('The Commitment line must belong to the bound Agreement.')
      const coverage = await getCommitmentLinePaymentCoverage(db, input.commitmentLineId, { ...input, currency })
      return { paidAmount: coverage.paidAmount }
    },
    validatePaymentAllocations: async input => {
      const currency = await prepareRead(input.excludePaymentId, input.currency)
      return await validateAgreementPaymentAllocations(db, agreementId, input.allocations, { ...input, currency })
    },
    getCommitmentPaymentCapacity: async input => {
      const currency = await prepareRead(input.excludePaymentId, input.currency)
      if (![agreementId, input.fiscalYearId, input.commitmentTypeId, ...(input.excludePaymentId ? [input.excludePaymentId] : [])]
        .every(isPositivePostgresBigintText)) {
        throw new Error('Agreement financial capacity requires positive bigint string identifiers.')
      }

      return { agreementId, capacityAmount: await getAgreementCommitmentPaymentCapacity(db, agreementId, { ...input, currency }) }
    }
  }
  return financials
}
