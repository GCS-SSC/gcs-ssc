export type AuthorizationResourceOwner =
  | {
    kind: 'agreement'
    subject?: 'agreement' | 'journal_voucher' | 'correction' | 'account_receivable'
    agreementId: string
    agencyId: string
  }
  | {
    kind: 'applicant_recipient'
    applicantRecipientId: string
    agencyId: string
  }
  | {
    kind: 'agency'
    subject?: 'agency' | 'account_receivable'
    agencyId: string
  }
  | {
    kind: 'transfer_payment_stream'
    agencyId: string
    transferPaymentId: string
    streamId: string
  }
  | {
    kind: 'funding_case'
    agencyId: string
    transferPaymentId: string
    streamId: string
    opportunityId: string
    intakeId: string
  }

export const getAuthorizationOwnerAgencyId = (
  owner: AuthorizationResourceOwner
): string => owner.agencyId
