import nodeProcess from 'node:process'

type MigrationReadiness = 'pending' | 'running' | 'ready' | 'failed'

interface MigrationGenerationState {
  databaseGenerationId: symbol
  promise: Promise<void>
  readiness: MigrationReadiness
}

const readinessStore = nodeProcess as NodeJS.Process & {
  __gcsSscMigrationGenerationState?: MigrationGenerationState
}

export const getMigrationReadiness = (): MigrationReadiness =>
  readinessStore.__gcsSscMigrationGenerationState?.readiness ?? 'pending'

export const getMigrationPromise = (databaseGenerationId: symbol): Promise<void> | undefined => {
  const state = readinessStore.__gcsSscMigrationGenerationState
  return state?.databaseGenerationId === databaseGenerationId ? state.promise : undefined
}

export const registerMigrationPromise = (
  databaseGenerationId: symbol,
  promise: Promise<void>
): void => {
  const existingState = readinessStore.__gcsSscMigrationGenerationState
  if (existingState) {
    if (existingState.databaseGenerationId === databaseGenerationId && existingState.promise === promise) return
    throw new Error('Migration state is already registered for another database generation')
  }

  readinessStore.__gcsSscMigrationGenerationState = {
    databaseGenerationId,
    promise,
    readiness: 'running'
  }
}

export const setMigrationReadiness = (
  databaseGenerationId: symbol,
  promise: Promise<void>,
  readiness: MigrationReadiness
): void => {
  const state = readinessStore.__gcsSscMigrationGenerationState
  if (state?.databaseGenerationId === databaseGenerationId && state.promise === promise) {
    state.readiness = readiness
  }
}

export const clearMigrationStateForDatabaseGeneration = (databaseGenerationId: symbol): void => {
  if (readinessStore.__gcsSscMigrationGenerationState?.databaseGenerationId === databaseGenerationId) {
    delete readinessStore.__gcsSscMigrationGenerationState
  }
}
