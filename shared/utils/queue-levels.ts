export const QUEUE_LEVELS = [
  { level: 0, cadenceMs: 10_000, retry: { initialDelayMs: 10_000, maximumDelayMs: 300_000 } },
  { level: 1, cadenceMs: 300_000, retry: { initialDelayMs: 300_000, maximumDelayMs: 3_600_000 } },
  { level: 2, cadenceMs: 1_800_000, retry: null },
  { level: 3, cadenceMs: 3_600_000, retry: null }
] as const satisfies ReadonlyArray<{
  level: number
  cadenceMs: number
  retry: { initialDelayMs: number; maximumDelayMs: number } | null
}>

export type QueueLevel = typeof QUEUE_LEVELS[number]['level']

export const getQueueLevel = (level: number) => QUEUE_LEVELS.find(definition => definition.level === level)

export const queueCycleAt = (date: Date, cadenceMs: number): Date =>
  new Date(Math.floor(date.getTime() / cadenceMs) * cadenceMs)

export const queueRetryDelayMs = (definition: typeof QUEUE_LEVELS[number], failures: number): number => {
  if (!definition.retry) return 0
  const { initialDelayMs, maximumDelayMs } = definition.retry
  return Math.min(maximumDelayMs, initialDelayMs * 2 ** Math.min(Math.max(failures - 1, 0), 32))
}

export const queueNextRunAt = (options: {
  cadenceMs: number; lastCycleAt: Date; retryNotBefore: Date | null
}): Date => new Date(Math.max(
  options.lastCycleAt.getTime() + options.cadenceMs,
  options.retryNotBefore ? Math.ceil(options.retryNotBefore.getTime() / options.cadenceMs) * options.cadenceMs : 0
))
