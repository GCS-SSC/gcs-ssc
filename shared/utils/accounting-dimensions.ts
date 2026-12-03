import type { TransferPaymentStreamChartOfAccountDimension } from '../types/schemas/transfer-payment'

export type AccountingDimensionLocale = 'en' | 'fr'

export const formatAccountingDimension = (
  dimension: TransferPaymentStreamChartOfAccountDimension,
  locale: AccountingDimensionLocale
) => `${locale === 'fr' ? dimension.label_fr : dimension.label_en} ${dimension.value}`

export const formatAccountingDimensions = (
  dimensions: TransferPaymentStreamChartOfAccountDimension[],
  locale: AccountingDimensionLocale,
  separator = ' | '
) => dimensions.map(dimension => formatAccountingDimension(dimension, locale)).join(separator)

export const getAccountingDimensionSearchValues = (
  dimensions: TransferPaymentStreamChartOfAccountDimension[]
) => dimensions.flatMap(dimension => [dimension.label_en, dimension.label_fr, dimension.value])
