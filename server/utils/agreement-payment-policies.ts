import { zeroMoney } from '~~/shared/utils/money'
import type { GcsExtensionAgreementFinancials, GcsExtensionPaymentCalculationResult } from '@gcs-ssc/extensions/server'
import { addMoney, subtractMoney, sumMoney, parseMoney, compareMoney, type Money } from '~~/shared/utils/money'
import { allocateAccountReceivableCoding } from '~~/shared/utils/account-receivable'

export type PaymentPeriodPosition = { fiscalYearOrder: number; month: number }
export type PaymentPeriodAmount = PaymentPeriodPosition & { amount: Money }
export type PaymentBudgetAmount = { fiscalYearOrder: number; amount: Money }
export type PaymentReconciledPeriod = {
  fiscalYearOrder: number; periodStart: number; periodEnd: number; claimId: string; applicantRecipientId: string
}
export type PaymentCreditMemoSource = Omit<PaymentReconciledPeriod, 'claimId'> & {
  id: string; receivableId: string; claimId: string | null; principal: Money; creditAmount: Money
}
export type PaymentFinancialSources = {
  agreementId: string
  currency: string
  selectedPeriod: PaymentPeriodPosition
  claims: PaymentPeriodAmount[]
  finalReconciliations: PaymentReconciledPeriod[]
  creditMemoSources: PaymentCreditMemoSource[]
  forecasts: PaymentPeriodAmount[]
  budgets: PaymentBudgetAmount[]
  fiscalYearOrders: number[]
  recordedPaid: Awaited<ReturnType<GcsExtensionAgreementFinancials['getRecordedPaidToDate']>>
  commitmentRemaining: Money
  holdbackPercent: string
  holdbackBasis: 'fullagreement' | 'finalfiscal'
}
const isOnOrBefore = (row: PaymentPeriodPosition, cutoff: PaymentPeriodPosition) =>
  row.fiscalYearOrder < cutoff.fiscalYearOrder
  || (row.fiscalYearOrder === cutoff.fiscalYearOrder && row.month <= cutoff.month)
const sumThrough = (rows: PaymentPeriodAmount[], cutoff: PaymentPeriodPosition, currency: string) =>
  sumMoney(rows.filter(row => isOnOrBefore(row, cutoff)).map(row => row.amount), currency)

export const lastReconciledClaimPeriodPolicy = (sources: PaymentFinancialSources): PaymentPeriodPosition | null =>
  sources.claims.filter(row => isOnOrBefore(row, sources.selectedPeriod))
    .reduce<PaymentPeriodPosition | null>((latest, row) =>
      latest === null || !isOnOrBefore(row, latest) ? row : latest, null)

export const claimsToLastClaimMonthPolicy = (sources: PaymentFinancialSources, lastClaim: PaymentPeriodPosition | null): Money =>
  lastClaim ? sumThrough(sources.claims, lastClaim, sources.currency) : zeroMoney(sources.currency)

export const paymentsToDatePolicy = (sources: PaymentFinancialSources): Money =>
  subtractMoney(parseMoney(sources.recordedPaid.recordedPaidAmount), parseMoney(sources.recordedPaid.accountReceivableRecoveryAmount))

export const creditMemosPolicy = (sources: PaymentFinancialSources): Money =>
  parseMoney(sources.recordedPaid.creditMemoAmount)

export const creditMemosForReconciledPeriodsPolicy = (sources: PaymentFinancialSources): Money => {
  const eligible: Money[] = []
  for (const receivableId of new Set(sources.creditMemoSources.map(row => row.receivableId))) {
    const rows = sources.creditMemoSources.filter(row => row.receivableId === receivableId)
    const allocations = allocateAccountReceivableCoding(rows[0]!.creditAmount, rows.map(row => ({
      id: row.id, egcs_fc_weight: row.principal, egcs_fc_capacity: row.principal
    })), sources.currency)
    for (const row of rows) {
      const final = sources.finalReconciliations.filter(claim =>
        claim.fiscalYearOrder === row.fiscalYearOrder && claim.applicantRecipientId === row.applicantRecipientId
        && (row.claimId === null || claim.claimId === row.claimId)
        && isOnOrBefore({ fiscalYearOrder: claim.fiscalYearOrder, month: claim.periodEnd }, sources.selectedPeriod))
      const reconciled = Array.from({ length: row.periodEnd - row.periodStart + 1 }, (_, index) => row.periodStart + index)
        .every(month => final.some(claim => claim.periodStart <= month && claim.periodEnd >= month))
      if (reconciled) eligible.push(allocations.find(allocation => allocation.id === row.id)!.egcs_fc_amount)
    }
  }
  return sumMoney(eligible, sources.currency)
}

export const forecastToLastClaimMonthPolicy = (sources: PaymentFinancialSources, lastClaim: PaymentPeriodPosition | null): Money =>
  lastClaim ? sumThrough(sources.forecasts, lastClaim, sources.currency) : zeroMoney(sources.currency)

export const forecastToPeriodEndPolicy = (sources: PaymentFinancialSources): Money =>
  sumThrough(sources.forecasts, sources.selectedPeriod, sources.currency)

export const commitmentRemainingPolicy = (sources: PaymentFinancialSources): Money => sources.commitmentRemaining

export const agreementBudgetPolicy = (sources: PaymentFinancialSources): Money =>
  sumMoney(sources.budgets.map(row => row.amount), sources.currency)

export const finalFiscalYearBudgetPolicy = (sources: PaymentFinancialSources): Money => {
  const finalYear = Math.max(...sources.fiscalYearOrders, sources.selectedPeriod.fiscalYearOrder)
  return sumMoney(sources.budgets.filter(row => row.fiscalYearOrder === finalYear).map(row => row.amount), sources.currency)
}

export const availableForDisbursementPolicy = (
  sources: PaymentFinancialSources,
  lastClaim: PaymentPeriodPosition | null,
  claims: Money,
  payments: Money,
  credits: Money
): Money => {
  const cutoffMonth = lastClaim?.fiscalYearOrder === sources.selectedPeriod.fiscalYearOrder ? lastClaim.month : -1
  const unclaimedForecast = sumMoney(sources.forecasts.filter(row =>
    row.fiscalYearOrder === sources.selectedPeriod.fiscalYearOrder && row.month > cutoffMonth).map(row => row.amount), sources.currency)
  const futureBudget = sumMoney(sources.budgets.filter(row =>
    row.fiscalYearOrder > sources.selectedPeriod.fiscalYearOrder).map(row => row.amount), sources.currency)
  return subtractMoney(addMoney(addMoney(claims, unclaimedForecast), futureBudget), subtractMoney(payments, credits))
}

export const buildAgreementPaymentFinancialInputs = (sources: PaymentFinancialSources): GcsExtensionPaymentCalculationResult => {
  const lastClaim = lastReconciledClaimPeriodPolicy(sources)
  const totalClaimsToLastClaimMonth = claimsToLastClaimMonthPolicy(sources, lastClaim)
  const totalPaymentsToDate = paymentsToDatePolicy(sources)
  const totalCreditMemos = creditMemosPolicy(sources)
  const totalCreditMemosForReconciledPeriods = creditMemosForReconciledPeriodsPolicy(sources)
  const totalForecastToLastClaimMonth = forecastToLastClaimMonthPolicy(sources, lastClaim)
  const totalForecastToPeriodEnd = forecastToPeriodEndPolicy(sources)
  const commitmentRemaining = commitmentRemainingPolicy(sources)
  const agreementTotal = agreementBudgetPolicy(sources)
  const finalFiscalYearTotal = finalFiscalYearBudgetPolicy(sources)
  const availableForDisbursementBeforeHoldback = availableForDisbursementPolicy(
    sources, lastClaim, totalClaimsToLastClaimMonth, totalPaymentsToDate, totalCreditMemos
  )

  if ((sources.recordedPaid.currency === null && compareMoney(totalPaymentsToDate, zeroMoney(sources.currency)) !== 0)
    || (sources.recordedPaid.currency !== null && sources.recordedPaid.currency.toLowerCase() !== sources.currency)) {
    throw new Error('The payment accounting currency does not match the Agreement.')
  }

  return {
    agreementId: sources.agreementId, currency: sources.currency,
    totalClaimsToLastClaimMonth, totalPaymentsToDate, totalCreditMemos, totalCreditMemosForReconciledPeriods, totalForecastToLastClaimMonth,
    totalForecastToPeriodEnd, commitmentRemaining, agreementTotal, finalFiscalYearTotal,
    availableForDisbursementBeforeHoldback, holdbackPercent: sources.holdbackPercent, holdbackBasis: sources.holdbackBasis
  }
}
