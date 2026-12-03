import type { H3Event } from 'h3'
import { badRequest } from '~~/server/utils/api-errors'

export type ConstraintErrorMapping = {
  code: string
  key: string
}

export const getDatabaseConstraintName = (error: unknown): string | null => {
  if (!error || typeof error !== 'object') return null

  const withConstraint = error as { constraint?: unknown; message?: unknown; detail?: unknown }
  if (typeof withConstraint.constraint === 'string' && withConstraint.constraint.length > 0) {
    return withConstraint.constraint
  }

  const candidates = [withConstraint.message, withConstraint.detail]
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue
    const match = candidate.match(/constraint ["']([^"']+)["']/i)
    if (match?.[1]) return match[1]
  }

  return null
}

export const throwIfMappedConstraintError = async (
  event: H3Event,
  error: unknown,
  sqlStateCodes: readonly string[],
  mappings: Record<string, ConstraintErrorMapping>
): Promise<never> => {
  if (!error || typeof error !== 'object') throw error

  const maybeCode = (error as { code?: unknown }).code
  if (typeof maybeCode !== 'string' || !sqlStateCodes.includes(maybeCode)) throw error

  const constraintName = getDatabaseConstraintName(error)
  if (!constraintName) throw error

  const mapped = mappings[constraintName]
  if (!mapped) throw error

  return await badRequest(event, mapped.code, mapped.key)
}
