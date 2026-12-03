import { QUEUE_LEVELS } from '../../shared/utils/queue-levels'

export const resolveEnabledQueueLevels = (env: NodeJS.ProcessEnv = process.env) => QUEUE_LEVELS.filter(({ level }) => {
  const key = `GCS_QUEUE_LEVEL_${level}_ENABLED`
  const value = env[key]
  if (value === 'true') return true
  if (value === 'false') return false
  if (value !== undefined) throw new Error(`${key} must be true or false`)
  return !(env.RAILWAY_PROJECT_ID && level < 2)
})

export const queuePollDelayMs = (levels: ReturnType<typeof resolveEnabledQueueLevels>, now: number): number => {
  const cadence = Math.min(...levels.map(level => level.cadenceMs))
  return cadence <= 300_000 ? 5000 : cadence - now % cadence
}
