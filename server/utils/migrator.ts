import { Migrator } from 'kysely'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { productionCoreMigrationProvider } from '../database/production-core-migrations'
import type { Migration, MigrationProvider } from 'kysely'

type DemoMigrationBundle = { demoMigrations: Record<string, Migration> }
type DemoMigrationLoader = (url: string) => Promise<DemoMigrationBundle>

const loadPackagedDemoMigration: DemoMigrationLoader = async (url) => {
  return await import(url) as DemoMigrationBundle
}

const resolveRuntimeModuleUrl = (): string => {
  const runtimeEntryPath = process.argv[1]
  if (runtimeEntryPath === undefined) {
    throw new Error('Runtime entry path is unavailable')
  }
  return pathToFileURL(resolve(runtimeEntryPath)).href
}

export const resolveProductionMigrationProvider = async (
  migrationMode: string | undefined,
  demoMigrationSuffix: string | undefined,
  demoMigrationLoader: DemoMigrationLoader = loadPackagedDemoMigration,
  moduleUrl: string = resolveRuntimeModuleUrl()
): Promise<MigrationProvider> => {
  const isDemoMode = migrationMode === 'webcontainer-demo' || migrationMode === 'demo'
  if (!isDemoMode || demoMigrationSuffix !== 'seed') {
    return productionCoreMigrationProvider
  }
  const demoMigration = await demoMigrationLoader(
    new URL('./demo-migrations/demo.mjs', moduleUrl).href
  )
  return {
    getMigrations: async () => ({
      ...await productionCoreMigrationProvider.getMigrations(),
      ...demoMigration.demoMigrations
    })
  }
}

export const resolveRuntimeMigrationProvider = async (): Promise<MigrationProvider> => {
  if (process.env.NODE_ENV === 'production') {
    if (process.env.ENVIRONMENT_TYPE === 'demo') {
      return await resolveProductionMigrationProvider('demo', 'seed')
    }

    return await resolveProductionMigrationProvider(
      process.env.GCS_RUNTIME_MIGRATION_MODE,
      process.env.GCS_DEMO_MIGRATION_SUFFIX
    )
  }

  const { coreMigrationProvider } = await import('../database/core-migrations')
  return coreMigrationProvider
}

export const useMigrator = async () => {
  const db = useDb()
  const provider = await resolveRuntimeMigrationProvider()
  return new Migrator({
    db,
    provider
  })
}
