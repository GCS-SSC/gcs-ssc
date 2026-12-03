import { useEvent, useRuntimeConfig } from 'nitropack/runtime'
import type { Kysely } from 'kysely'
import type { Database } from '~~/shared/types/database'
import { auditRequestSnapshot } from './audit-request'
import {
  acquireDatabaseLease,
  destroyDatabase,
  useDatabase,
  type DatabaseLease,
  type DatabaseRuntimeDependencies
} from '../database/runtime'

export { parsePostgresDate, resolveDatabaseConfig } from '../database/runtime'
export type { DatabaseLease } from '../database/runtime'

declare module 'h3' {
  interface H3EventContext {
    $db: Kysely<Database>
    $dbHealthCheck: () => Promise<void>
  }
}

const dependencies: DatabaseRuntimeDependencies = {
  config: () => useRuntimeConfig(),
  context: {
    type: 'http',
    accessRequest: () => {
      try {
        return useEvent().context.accessLogRequest
      } catch {
        return undefined
      }
    },
    identity: () => {
      let event
      try {
        event = useEvent()
      // eslint-disable-next-line no-empty
      } catch {}
      if (!event) throw new Error('Audit execution requires an HTTP event or explicit identity')
      const actorUserId = event.context.$authContext?.userId ?? event.context.auditActorUserId ?? null
      return { execution: { type: 'global' }, http: auditRequestSnapshot(event), actorUserId, actorKind: actorUserId ? 'user' : 'anonymous',
        requestId: event.context.auditRequestId ?? null,
        protected: event.path.startsWith('/api/') && !event.path.startsWith('/api/auth/') }
    }
  }
}

export const useDb = (): Kysely<Database> => useDatabase(dependencies)

export const acquireDbLease = async (): Promise<DatabaseLease> => await acquireDatabaseLease(dependencies)

export const destroyDb = destroyDatabase
