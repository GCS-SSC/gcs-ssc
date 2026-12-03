import { computed, getCurrentScope, onScopeDispose, shallowRef } from 'vue'
import type { Ref } from 'vue'

type ModalSessionState =
  | { kind: 'closed' }
  | { kind: 'open'; session: number }
  | { kind: 'disposed' }

export const useModalSession = () => {
  const state: Ref<ModalSessionState> = shallowRef({ kind: 'closed' })
  let nextSession = 0
  const isDisposed = () => state.value.kind === 'disposed'
  const captureSession = () => state.value.kind === 'open' ? state.value.session : null
  const isOpen = computed({
    get: () => state.value.kind === 'open',
    set: (open: boolean) => {
      if (isDisposed() || open === (state.value.kind === 'open')) return
      state.value = open ? { kind: 'open', session: ++nextSession } : { kind: 'closed' }
    }
  })

  const isCurrentSession = (session: number | null) => !isDisposed() && captureSession() === session

  const isLatestSession = (session: number | null) => !isDisposed() && session !== null && session === nextSession

  if (getCurrentScope()) {
    onScopeDispose(() => {
      state.value = { kind: 'disposed' }
    })
  }

  return { isOpen, captureSession, isCurrentSession, isLatestSession, isDisposed }
}
