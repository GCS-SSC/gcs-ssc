import { parseSafeDecimal } from '~~/shared/utils/decimal'

export const projectAgencyCostLineItem = <T extends { egcs_ay_percentage: string | null }>(row: T) => {
  const { egcs_ay_percentage: percentage, ...fields } = row
  return {
    ...fields,
    egcs_ay_percentage: percentage === null ? null : parseSafeDecimal(String(percentage))
  }
}

export const projectStreamCostLineItem = <T extends { egcs_tp_costsharingratio: string }>(row: T) => {
  const { egcs_tp_costsharingratio: ratio, ...fields } = row
  return { ...fields, egcs_tp_costsharingratio: parseSafeDecimal(String(ratio)) }
}
