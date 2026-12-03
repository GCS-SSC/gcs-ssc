import type { AccountReceivableDetail } from '~~/shared/types/account-receivable'
import type { Money } from '~~/shared/utils/money'
import { accountReceivableReference } from '~/utils/account-receivable-display'

export type AccountReceivableAdjustmentRow = {
  id: string
  reference: string
  createdAt: string
  amount: Money | null
  adjustment: AccountReceivableDetail['egcs_fc_adjustments'][number]
}

export const buildAccountReceivableAdjustmentRows = (receivable: Pick<AccountReceivableDetail, 'egcs_fc_adjustments'>): AccountReceivableAdjustmentRow[] =>
  receivable.egcs_fc_adjustments.map(adjustment => ({
    id: adjustment.id,
    adjustment,
    reference: accountReceivableReference(adjustment),
    createdAt: adjustment.egcs_fc_createdat,
    amount: adjustment.egcs_fc_outcome === 'posted' ? adjustment.egcs_fc_approvedamount : null
  })).sort((left, right) => right.createdAt.localeCompare(left.createdAt) || left.id.localeCompare(right.id))
