import { normalizeTextKey } from '~~/server/utils/transfer-payment-uniqueness'

export const buildAmendmentTypeKey = (input: {
  egcs_tp_amended: string
  egcs_tp_name_en: string
  egcs_tp_name_fr: string
}): string => {
  return JSON.stringify([
    input.egcs_tp_amended,
    normalizeTextKey(input.egcs_tp_name_en),
    normalizeTextKey(input.egcs_tp_name_fr)
  ])
}

export const buildAmendmentSubtypeKey = (input: {
  egcs_tp_amendedtype: string
  egcs_tp_name_en: string
  egcs_tp_name_fr: string
}): string => {
  return [
    String(input.egcs_tp_amendedtype),
    normalizeTextKey(input.egcs_tp_name_en),
    normalizeTextKey(input.egcs_tp_name_fr)
  ].join('|')
}

export const buildMonitorTypeKey = (input: {
  egcs_tp_name_en: string
  egcs_tp_name_fr: string
}): string => {
  return [normalizeTextKey(input.egcs_tp_name_en), normalizeTextKey(input.egcs_tp_name_fr)].join('|')
}

export const buildAreaOfExpertiseKey = (input: {
  egcs_tp_name_en: string
  egcs_tp_name_fr: string
}): string => {
  return [normalizeTextKey(input.egcs_tp_name_en), normalizeTextKey(input.egcs_tp_name_fr)].join('|')
}
