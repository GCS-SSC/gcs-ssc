import type { ActionContext } from '~/composables/useActionContext'

export type CommittedSettlementResult =
  | { kind: 'refreshed' }
  | { kind: 'unavailable'; error: unknown }
  | { kind: 'retired' }

export type CommittedReadbackResult =
  | { kind: 'available' }
  | { kind: 'unavailable'; error: unknown }

export type CapturedCommittedSettlement = {
  canDispatch: () => boolean
  settle: () => Promise<CommittedSettlementResult>
}

export type CaptureCommittedSettlement = () => CapturedCommittedSettlement | null

export const useCommittedSettlement = (options: {
  context: ActionContext
  settle: () => Promise<CommittedReadbackResult>
}): CaptureCommittedSettlement => () => {
  const operation = options.context.capture()
  if (!operation?.canDispatch()) return null

  return {
    canDispatch: operation.canDispatch,
    settle: async () => {
      if (!operation.isCurrent()) return { kind: 'retired' }
      try {
        const readback = await options.settle()
        if (!operation.isCurrent()) return { kind: 'retired' }
        return readback.kind === 'available' ? { kind: 'refreshed' } : readback
      } catch (error) {
        return operation.isCurrent() ? { kind: 'unavailable', error } : { kind: 'retired' }
      }
    }
  }
}
