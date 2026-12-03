import type { AccountReceivableRecoveryMethod } from '../utils/account-receivable'
import type { Money } from '../utils/money'
import type { Currency_Codes } from './database'
import type { AccountReceivableOffsetMemoApplication } from './account-receivable'

export type ProponentAccountReceivableRow = {
  id: string
  egcs_fc_fundingagreement: string
  egcs_fc_agreementnumber: string
  egcs_fc_number: number
  egcs_fc_linkedreceivable: string | null
  egcs_fc_status: string
  egcs_fc_currency: Currency_Codes
  egcs_fc_typename_en: string
  egcs_fc_typename_fr: string
  egcs_fc_fiscalyeardisplay: string
  egcs_fc_originalamount: Money
  egcs_fc_approvedamount: Money
  egcs_fc_effectiverecoverymethod: AccountReceivableRecoveryMethod | null
}

export type ProponentCreditMemoApplication = AccountReceivableOffsetMemoApplication & {
  egcs_fc_fundingagreement: string
  egcs_fc_agreementnumber: string
}

export type ProponentCreditMemoRow = {
  id: string
  egcs_fc_creditmemoreference: string
  egcs_fc_agency: string
  egcs_fc_agencyname_en: string
  egcs_fc_agencyname_fr: string
  egcs_fc_currency: Currency_Codes
  egcs_fc_amount: Money
  egcs_fc_createdat: string
} & (
  | { egcs_fc_kind: 'cash'; egcs_fc_status: string; egcs_fc_receiveddate: string; egcs_fc_candelete: boolean; egcs_fc_candelete_role?: boolean }
  | {
    egcs_fc_kind: 'automatic'
    egcs_fc_status: null
    egcs_fc_receivableoutstanding: Money
    egcs_fc_originapplication: ProponentCreditMemoApplication | null
    egcs_fc_applications: ProponentCreditMemoApplication[]
  }
)

export type ProponentAccountBalanceRow = {
  id: string
  egcs_fc_agency: string
  egcs_fc_agencyname_en: string
  egcs_fc_agencyname_fr: string
  egcs_fc_currency: Currency_Codes
  egcs_fc_debitamount: Money
  egcs_fc_creditamount: Money
  egcs_fc_netamount: Money
  egcs_fc_receivableamount: Money
  egcs_fc_refundableamount: Money
}
