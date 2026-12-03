import type { H3Event } from 'h3'
import { parseI18n } from './api-validate'
import {
  FundingCaseAgreementBudgetLineItemFundingTotalsSchema,
  FundingCaseAgreementBudgetLineTextSchema,
  budgetLineTextPairs,
  FundingCaseAgreementPeriodRangeSchema,
  type FundingCaseAgreementBudgetLineItem,
  type FundingCaseAgreementBudgetLineItemPatch,
  type FundingCaseAgreementClaimPatch,
  type FundingCaseAgreementPaymentPatch
} from '~~/shared/types/schemas'
import type { Money } from '~~/shared/utils/money'

type BudgetFundingState = {
  egcs_fc_totalamount: Money
  egcs_fc_programfunding: Money
  egcs_fc_fundingsources: Array<{ egcs_fc_fundingsubtype: string, egcs_fc_amount: Money }>
}

type PeriodState = {
  egcs_fc_periodstart: number
  egcs_fc_periodend: number
}

export const validateMergedBudgetLineItemFundingPatch = async (
  event: H3Event,
  existing: BudgetFundingState,
  patch: FundingCaseAgreementBudgetLineItemPatch
) => await parseI18n(event, FundingCaseAgreementBudgetLineItemFundingTotalsSchema, {
  egcs_fc_totalamount: patch.egcs_fc_totalamount ?? existing.egcs_fc_totalamount,
  egcs_fc_programfunding: patch.egcs_fc_programfunding ?? existing.egcs_fc_programfunding,
  egcs_fc_fundingsources: patch.egcs_fc_fundingsources ?? existing.egcs_fc_fundingsources
})

export const validateMergedBudgetLineTextPatch = async (
  event: H3Event,
  existing: Pick<FundingCaseAgreementBudgetLineItem, typeof budgetLineTextPairs[number][number]>,
  patch: FundingCaseAgreementBudgetLineItemPatch
) => {
  if (budgetLineTextPairs.some(pair => pair.some(field => Object.hasOwn(patch, field)))) {
    await parseI18n(event, FundingCaseAgreementBudgetLineTextSchema, { ...existing, ...patch })
  }
}

export const validateMergedFinancialPeriodPatch = async (
  event: H3Event,
  existing: PeriodState,
  patch: FundingCaseAgreementClaimPatch | FundingCaseAgreementPaymentPatch
) => await parseI18n(event, FundingCaseAgreementPeriodRangeSchema, {
  egcs_fc_periodstart: patch.egcs_fc_periodstart ?? existing.egcs_fc_periodstart,
  egcs_fc_periodend: patch.egcs_fc_periodend ?? existing.egcs_fc_periodend
})
