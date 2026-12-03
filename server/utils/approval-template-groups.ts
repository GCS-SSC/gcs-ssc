import type { H3Event } from 'h3'
import type { Kysely, Transaction } from 'kysely'
import type { Database } from '~~/shared/types/database'
import { badRequest } from './api-errors'
import { isAssignableGroup } from './group-eligibility'

export const assertApprovalTemplateGroups = async (
  event: H3Event,
  db: Kysely<Database> | Transaction<Database>,
  agencyId: string | null,
  groupIds: Array<string | null | undefined>
) => {
  const unique = [...new Set(groupIds.filter((id): id is string => Boolean(id)))]
  for (const id of unique) {
    if (!agencyId || !await isAssignableGroup(db, id, agencyId)) {
      return await badRequest(event, 'APPROVAL_TEMPLATE_GROUP_INVALID', 'apiErrors.request.invalid')
    }
  }
}
