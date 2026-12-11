import type { H3Event } from 'h3'
import type { Kysely } from 'kysely'
import type { Database } from '~~/shared/types/database'
import { forbidden } from './api-errors'
import { canAccessEntityAssignmentOwner, resolveAssignmentActor, resolveEntityAssignmentOwner } from './entity-assignment'

export const authorizeClaimReconcileOwnerRead = async (event: H3Event, reconcileId: string) => {
  const db = event.context.$db
  const actor = await resolveAssignmentActor(event)
  const owner = await resolveEntityAssignmentOwner(db, 'fundingclaimreconcile', reconcileId)
  if (!owner || !await canAccessEntityAssignmentOwner(actor.auth, owner, 'read', db)) return await forbidden(event)
  return { actor, owner }
}

export const resolveClaimReconcileLineMatch = (db: Kysely<Database>, reconcileId: string, lineId: string) => db
  .selectFrom('Funding_Case_Agreement_Claim_Reconcile_Line_Item')
  .select('id')
  .where('id', '=', lineId)
  .where('egcs_fc_fundingagreementclaimreconcile', '=', reconcileId)
  .where('_deleted', '=', false)
  .executeTakeFirst()
