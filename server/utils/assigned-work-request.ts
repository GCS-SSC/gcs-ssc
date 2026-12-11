import type { H3Event } from 'h3'
import type { z } from 'zod'
import type { AssignedWorkQuerySchema } from '~~/shared/types/schemas'
import { requireFreshAuthContext } from '~~/server/auth/authorize'
import { queryAssignedWorkDashboard } from './assigned-work-query'

export const queryAssignedWorkForRequest = async (event: H3Event, query: z.infer<typeof AssignedWorkQuerySchema>) => {
  return await event.context.$db.transaction().setIsolationLevel('repeatable read').execute(async trx => {
    const auth = await requireFreshAuthContext(event, trx)
    return await queryAssignedWorkDashboard(trx, event, auth, query)
  })
}
