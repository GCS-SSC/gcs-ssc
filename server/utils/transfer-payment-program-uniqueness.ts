import { normalizeTextKey } from '~~/server/utils/transfer-payment-uniqueness'

export const buildProgramStreamNameKey = (input: {
  egcs_tp_name_en: string
  egcs_tp_name_fr: string
}): string => {
  return [normalizeTextKey(input.egcs_tp_name_en), normalizeTextKey(input.egcs_tp_name_fr)].join('|')
}

export const buildOutcomeNameKey = (input: {
  egcs_tp_name_en: string
  egcs_tp_name_fr: string
}): string => {
  return [normalizeTextKey(input.egcs_tp_name_en), normalizeTextKey(input.egcs_tp_name_fr)].join('|')
}

export const buildObjectiveKey = (input: {
  egcs_tp_objective_en: string
  egcs_tp_objective_fr: string
}): string => {
  return [normalizeTextKey(input.egcs_tp_objective_en), normalizeTextKey(input.egcs_tp_objective_fr)].join('|')
}

export const buildBudgetFiscalYearKey = (input: {
  egcs_tp_fiscalyear: string
}): string => {
  return String(input.egcs_tp_fiscalyear)
}

export const buildPerformanceIndicatorNameKey = (input: {
  tempOutcomeId?: string
  egcs_tp_transferpaymentoutcome?: string
  egcs_tp_name_en: string
  egcs_tp_name_fr: string
}): string => {
  const outcomeKey = String(input.egcs_tp_transferpaymentoutcome ?? input.tempOutcomeId ?? '')
  return [outcomeKey, normalizeTextKey(input.egcs_tp_name_en), normalizeTextKey(input.egcs_tp_name_fr)].join('|')
}
