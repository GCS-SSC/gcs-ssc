import type { H3Event } from 'h3'
import type { StaticGrantAction } from '~~/shared/auth/actions'
import type { AuthorizationSubject } from '~~/shared/auth/abilities'
import { requireAuthContext } from './authorize'

type CollectionGrantRequest =
  | { subject: AuthorizationSubject, action: StaticGrantAction }
  | { action: 'manage_assignments', subject?: never }

export const authorizeCollectionGrants = async (event: H3Event, request: CollectionGrantRequest) => {
  const { userAbilities } = await requireAuthContext(event)
  return userAbilities.getGrants().filter(grant =>
    grant.action === request.action && (request.subject === undefined || grant.subject === request.subject)
  )
}

export const authorizeJournalVoucherPaymentLookup = async (event: H3Event) => {
  const { userAbilities } = await requireAuthContext(event)
  const grants = userAbilities.getGrants()
  return {
    read: grants.filter(grant => grant.subject === 'agreement' && grant.action === 'read'),
    create: grants.filter(grant => grant.subject === 'journal_voucher' && grant.action === 'create')
  }
}

export const authorizeProgramCollection = async (
  event: H3Event,
  subject: 'funding_case' | 'transfer_payment'
) => {
  const { userAbilities } = await requireAuthContext(event)
  return (agencyId: string, programId: string) => userAbilities.authorize(subject, 'create', {
    type: 'entity',
    agencyId,
    path: [{ type: 'transfer_payment', id: programId }]
  })
}
