import { computed, ref, shallowReactive, shallowRef } from 'vue'
import type { ComputedRef, Ref } from 'vue'

type CrudModalOptions<T, U> =
  | {
    createState: () => U
    updateState: (item: T) => U
  }
  | {
    createState?: never
    updateState: (item: T) => U
  }

export type CrudModalSession = number

type CrudModalState<U> =
  | { kind: 'closed' }
  | { kind: 'create' | 'update'; session: CrudModalSession; draft: Ref<U | null> }

export interface CrudModalSessionLifecycle {
  captureSession: () => CrudModalSession | null
  closeSession: (session: CrudModalSession | null) => boolean
}

export const useCrudModalPending = (captureSession: () => CrudModalSession | null) => {
  const pendingSessions = shallowReactive(new Set<CrudModalSession | null>())
  const isPending: ComputedRef<boolean> = computed(() => pendingSessions.has(captureSession()))

  const begin = (session: CrudModalSession | null) => {
    if (pendingSessions.has(session)) return false
    pendingSessions.add(session)
    return true
  }

  const end = (session: CrudModalSession | null) => {
    pendingSessions.delete(session)
  }

  return { isPending, begin, end }
}

export const useCrudModal = <T, U = Partial<T>>(options: CrudModalOptions<T, U>) => {
  const modalState: Ref<CrudModalState<U>> = shallowRef({ kind: 'closed' })
  let nextSession: CrudModalSession = 0

  const isOpen = computed({
    get: () => modalState.value.kind !== 'closed',
    set: (open: boolean) => {
      if (!open) close()
    }
  })
  const selected = computed({
    get: () => modalState.value.kind === 'closed' ? null : modalState.value.draft.value,
    set: (draft: U | null) => {
      if (modalState.value.kind !== 'closed') modalState.value.draft.value = draft
    }
  })

  const beginSession = (kind: 'create' | 'update', value: U) => {
    const draft: Ref<U | null> = ref(null)
    draft.value = value
    modalState.value = { kind, session: ++nextSession, draft }
  }

  const openCreate = () => {
    if (!options.createState) {
      throw new Error('useCrudModal requires createState to open create mode')
    }

    beginSession('create', options.createState())
  }

  const openUpdate = (item: T) => {
    beginSession('update', options.updateState(item))
  }

  const close = () => {
    modalState.value = { kind: 'closed' }
  }

  const captureSession = () => modalState.value.kind === 'closed' ? null : modalState.value.session

  const isCurrentSession = (session: CrudModalSession | null) => (
    session !== null
    && modalState.value.kind !== 'closed'
    && modalState.value.session === session
  )

  const isLatestSession = (session: CrudModalSession | null) => session !== null && session === nextSession

  const closeSession = (session: CrudModalSession | null) => {
    if (!isCurrentSession(session)) {
      return false
    }

    close()
    return true
  }

  return {
    isOpen,
    selected,
    openCreate,
    openUpdate,
    close,
    captureSession,
    isCurrentSession,
    isLatestSession,
    closeSession
  }
}
