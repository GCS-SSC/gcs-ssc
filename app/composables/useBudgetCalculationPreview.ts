import { computed, type Ref } from 'vue'
import type { FundingCaseAgreementBudgetLineItemForm, FundingCaseAgreementBudgetLineItemRow } from '~~/shared/types/funding-case-agreement-ui'
import { calculateBudgetPercentages } from '~~/shared/utils/budget-percentage'
import { parseMoney, zeroMoney } from '~~/shared/utils/money'

export const useBudgetCalculationPreview = (
  state: Ref<FundingCaseAgreementBudgetLineItemForm | null>, rows: Ref<FundingCaseAgreementBudgetLineItemRow[]>
) => computed(() => {
  const draft = state.value
  if (!draft || !draft.egcs_fc_calculationmode || draft.egcs_fc_calculationmode === 'manual') return null
  try {
    const id = draft.id ?? '__preview__'
    const candidates = [...rows.value.filter(row => row.id !== id && !row.egcs_fc_pendingfunding), { ...draft, id }]
    const amounts = calculateBudgetPercentages(candidates.map(row => ({
      id: row.id!, versionId: 'preview', fiscalYearId: row.egcs_fc_fundingagreementbudgetfiscalyear!,
      currency: row.egcs_fc_currency!, categoryId: row.calculation_category_id!,
      mode: row.egcs_fc_calculationmode ?? 'manual', sourceCategoryId: row.egcs_fc_sourcecategory ?? null,
      percentage: row.egcs_fc_percentage ?? null, programFunding: row.egcs_fc_programfunding === undefined ? zeroMoney(row.egcs_fc_currency!) : parseMoney(row.egcs_fc_programfunding)
    })))
    return amounts.get(id) ?? null
  } catch { return null }
})
