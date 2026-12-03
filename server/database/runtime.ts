import { createAuditDialect, type AuditControl } from '../utils/audit-driver'
import { auditScope, withoutAuditCapture } from '../utils/audit-context'
import { registerAuditControl, resolveAccessLogEnabled, resolveAuditRetention } from '../utils/audit-runtime'
import nodeProcess from 'node:process'
import { Kysely, PostgresDialect, sql } from 'kysely'
import { KyselyPGlite } from 'kysely-pglite'
import { types as pgliteTypes } from '@electric-sql/pglite'
import { citext } from '@electric-sql/pglite/contrib/citext'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'
import pg from 'pg'
import type { Database } from '~~/shared/types/database'
import {
  buildPostgresHealthPoolConfig,
  buildPostgresPoolConfig,
  resolvePostgresTimeoutConfig,
  type PostgresTimeoutRuntimeConfig
} from '../utils/database-config'
import { executeBoundedPostgresHealthQuery } from '../utils/database-health'
import { clearMigrationStateForDatabaseGeneration } from '../utils/migration-readiness'
import { createAccessLogStore } from '../utils/access-log-store'
import { resolveAccessLogStorageConfig, resolveAccessLogFlushBudget } from '../utils/access-log-storage'

interface DatabaseGeneration {
  id: symbol
  database: Kysely<Database>
  healthCheck: () => Promise<void>
  destroy: () => Promise<void>
  leases: Set<symbol>
}

type DatabaseRegistry =
  | { kind: 'empty' }
  | { kind: 'active'; generation: DatabaseGeneration }
  | { kind: 'retiring'; generationId: symbol; promise: Promise<void> }

const databaseProcess = nodeProcess as NodeJS.Process & {
  __gcsSscDatabaseRegistry?: DatabaseRegistry
}

const getDatabaseRegistry = (): DatabaseRegistry => databaseProcess.__gcsSscDatabaseRegistry ??= { kind: 'empty' }

export interface DatabaseRuntimeConfig extends PostgresTimeoutRuntimeConfig {
  databaseUrl?: string
  pgliteDataDir?: string
  accessDatabaseUrl?: string
  pgliteAccessDataDir?: string
}

export interface DatabaseRuntimeDependencies {
  config: () => DatabaseRuntimeConfig
  context: {
    type: 'http'
    identity: AuditControl['identity']
    accessRequest: NonNullable<AuditControl['accessRequest']>
  } | { type: 'standalone' }
}

export const environmentDatabaseRuntimeConfig = (env: NodeJS.ProcessEnv = nodeProcess.env): DatabaseRuntimeConfig => ({
  databaseUrl: env.NUXT_DATABASE_URL,
  pgliteDataDir: env.NUXT_PGLITE_DATA_DIR,
  accessDatabaseUrl: env.NUXT_ACCESS_DATABASE_URL,
  pgliteAccessDataDir: env.NUXT_PGLITE_ACCESS_DATA_DIR,
  postgresStatementTimeoutMs: env.NUXT_POSTGRES_STATEMENT_TIMEOUT_MS,
  postgresLockTimeoutMs: env.NUXT_POSTGRES_LOCK_TIMEOUT_MS,
  postgresIdleInTransactionSessionTimeoutMs: env.NUXT_POSTGRES_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS,
  postgresHealthQueryTimeoutMs: env.NUXT_POSTGRES_HEALTH_QUERY_TIMEOUT_MS
})

interface ResolvedDatabaseConfig {
  databaseUrl: string
  pgliteDataDir: string
}

export const parsePostgresDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`)

const configuredValue = (environmentValue: string | undefined, runtimeValue: string | undefined): string => {
  if (environmentValue !== undefined && environmentValue.trim().length > 0) {
    return environmentValue.trim()
  }
  if (runtimeValue !== undefined) {
    return runtimeValue
  }
  return ''
}

export const resolveDatabaseConfig = (
  config: DatabaseRuntimeConfig,
  env: NodeJS.ProcessEnv = nodeProcess.env
): ResolvedDatabaseConfig => ({
  databaseUrl: configuredValue(env.DATABASE_URL, config.databaseUrl),
  pgliteDataDir: configuredValue(env.PGLITE_DATA_DIR, config.pgliteDataDir)
})

const createDatabase = (dependencies: DatabaseRuntimeDependencies): Omit<DatabaseGeneration, 'id' | 'leases'> => {
  resolveAuditRetention()
  const audit: AuditControl = {
    enabled: false,
    accessEnabled: resolveAccessLogEnabled(),
    accessRequest: () => {
      const scope = auditScope.getStore()
      if (scope?.identity) return scope.accessRequest
      return dependencies.context.type === 'http' ? dependencies.context.accessRequest() : undefined
    },
    report: event => {
      if (event.event === 'audit.access_queue') console.info(event)
      else console.error(event)
    },
    identity: () => {
      const scoped = auditScope.getStore()?.identity
      if (scoped) return scoped
      if (dependencies.context.type === 'http') return dependencies.context.identity()
      throw new Error('Audit execution requires an HTTP event or explicit identity')
    }
  }
  const config = dependencies.config()
  const {
    databaseUrl,
    pgliteDataDir
  } = resolveDatabaseConfig(config)

  if (!databaseUrl && !pgliteDataDir) {
    throw new Error('No database configuration provided (DATABASE_URL or PGLITE_DATA_DIR)')
  }

  const accessConfig = resolveAccessLogStorageConfig({ databaseUrl, pgliteDataDir }, config)
  audit.accessMaxBatchesPerFlush = resolveAccessLogFlushBudget()
  let accessStore: ReturnType<typeof createAccessLogStore> | undefined
  const getAccessStore = () => accessStore ??= createAccessLogStore(accessConfig, audit.report)
  audit.persistAccess = async events => await getAccessStore().persist(events)
  audit.expireAccess = async days => await getAccessStore().expire(days)
  audit.accessDatabase = async () => {
    const store = getAccessStore()
    await store.initialize()
    return store.database
  }

  if (databaseUrl) {
    const timeouts = resolvePostgresTimeoutConfig(config)
    pg.types.setTypeParser(pg.types.builtins.NUMERIC, String)
    pg.types.setTypeParser(pg.types.builtins.DATE, parsePostgresDate)
    pg.defaults.parseInputDatesAsUTC = true

    const applicationPool = new pg.Pool(buildPostgresPoolConfig(databaseUrl, timeouts))
    const healthPool = new pg.Pool(buildPostgresHealthPoolConfig(databaseUrl, timeouts.healthQueryTimeoutMs))
    const database = new Kysely<Database>({
      dialect: createAuditDialect(new PostgresDialect({ pool: applicationPool }), false, audit)
    })

    registerAuditControl(database, audit)
    return {
      database,
      healthCheck: async () => await executeBoundedPostgresHealthQuery(
        healthPool,
        timeouts.healthQueryTimeoutMs
      ),
      destroy: async () => {
        const results = await Promise.allSettled([
          database.destroy(),
          healthPool.end()
        ])
        const accessResult = await Promise.allSettled([accessStore?.destroy()])
        const failure = [...results, ...accessResult].find((result): result is PromiseRejectedResult => result.status === 'rejected')
        if (failure) throw failure.reason
      }
    }
  }

  const dialect = new KyselyPGlite(pgliteDataDir, {
    extensions: { citext, pg_trgm },
    parsers: {
      [pgliteTypes.INT8]: String,
      [pgliteTypes.NUMERIC]: String
    }
  }).dialect
  const database = new Kysely<Database>({ dialect: createAuditDialect(dialect, true, audit) })
  registerAuditControl(database, audit)

  return {
    database,
    healthCheck: async () => {
      await withoutAuditCapture(() => sql`SELECT 1`.execute(database))
    },
    destroy: async () => {
      try {
        await database.destroy()
      } finally {
        await accessStore?.destroy()
      }
    }
  }
}

const createDatabaseGeneration = (dependencies: DatabaseRuntimeDependencies): DatabaseGeneration => {
  const database = createDatabase(dependencies)
  return {
    id: Symbol('gcs-ssc-database-generation'),
    ...database,
    leases: new Set<symbol>()
  }
}

export const useDatabase = (dependencies: DatabaseRuntimeDependencies): Kysely<Database> =>
  getDatabaseGeneration(dependencies).database

const getDatabaseGeneration = (dependencies: DatabaseRuntimeDependencies): DatabaseGeneration => {
  const state = getDatabaseRegistry()
  if (state.kind === 'active') return state.generation
  if (state.kind === 'retiring') throw new Error('Database generation is shutting down')

  const generation = createDatabaseGeneration(dependencies)
  databaseProcess.__gcsSscDatabaseRegistry = { kind: 'active', generation }
  return generation
}

export interface DatabaseLease {
  database: Kysely<Database>
  generationId: symbol
  healthCheck: () => Promise<void>
  release: () => Promise<void>
}

const retireDatabaseGeneration = (generation: DatabaseGeneration): Promise<void> => {
  const state = getDatabaseRegistry()
  if (state.kind !== 'active' || state.generation !== generation) return Promise.resolve()

  const retirement: Extract<DatabaseRegistry, { kind: 'retiring' }> = {
    kind: 'retiring',
    generationId: generation.id,
    promise: Promise.resolve().then(async () => {
      try {
        await generation.destroy()
      } finally {
        if (getDatabaseRegistry() === retirement) {
          databaseProcess.__gcsSscDatabaseRegistry = { kind: 'empty' }
        }
      }
    })
  }
  databaseProcess.__gcsSscDatabaseRegistry = retirement
  clearMigrationStateForDatabaseGeneration(generation.id)
  return retirement.promise
}

export const acquireDatabaseLease = async (dependencies: DatabaseRuntimeDependencies): Promise<DatabaseLease> => {
  let state = getDatabaseRegistry()
  while (state.kind === 'retiring') {
    await state.promise
    state = getDatabaseRegistry()
  }

  const generation = getDatabaseGeneration(dependencies)
  const leaseId = Symbol('gcs-ssc-database-lease')
  generation.leases.add(leaseId)

  const release = async (): Promise<void> => {
    if (!generation.leases.delete(leaseId)) return
    if (generation.leases.size > 0) return
    await retireDatabaseGeneration(generation)
  }

  return {
    database: generation.database,
    generationId: generation.id,
    healthCheck: generation.healthCheck,
    release
  }
}

export const destroyDatabase = async (): Promise<void> => {
  const state = getDatabaseRegistry()
  if (state.kind === 'active') {
    await retireDatabaseGeneration(state.generation)
  } else if (state.kind === 'retiring') {
    await state.promise
  }
}
