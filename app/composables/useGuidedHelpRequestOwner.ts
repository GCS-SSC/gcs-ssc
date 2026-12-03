import { computed, getCurrentScope, onScopeDispose, shallowRef } from 'vue'

type GuidedHelpRequestState<TAction extends string> =
  | { kind: 'idle' }
  | { kind: 'pending'; request: symbol; action: TAction }
  | { kind: 'success'; request: symbol; action: TAction }
  | { kind: 'error'; request: symbol; action: TAction; error: unknown }
  | { kind: 'disposed' }

export const useGuidedHelpRequestOwner = <TAction extends string>() => {
  const current = shallowRef<GuidedHelpRequestState<TAction>>({ kind: 'idle' })
  const state = computed(() => current.value)
  const pending = computed(() => current.value.kind === 'pending')
  const status = computed(() => current.value.kind)

  const begin = (action: TAction): symbol | null => {
    if (current.value.kind === 'disposed') return null
    const request = Symbol(action)
    current.value = { kind: 'pending', request, action }
    return request
  }
  const isCurrent = (request: symbol) => 'request' in current.value && current.value.request === request
  const succeed = (request: symbol) => {
    if (current.value.kind !== 'pending' || !isCurrent(request)) return false
    current.value = { kind: 'success', request, action: current.value.action }
    return true
  }
  const fail = (request: symbol, error: unknown) => {
    if (current.value.kind !== 'pending' || !isCurrent(request)) return false
    current.value = { kind: 'error', request, action: current.value.action, error }
    return true
  }
  const reset = () => {
    if (current.value.kind !== 'disposed') current.value = { kind: 'idle' }
  }
  const dispose = () => {
    current.value = { kind: 'disposed' }
  }
  if (getCurrentScope()) onScopeDispose(dispose)

  return { state, pending, status, begin, isCurrent, succeed, fail, reset, dispose }
}
