import { shallowReactive } from 'vue'

export const useOperationLane = <Key>() => {
  const pending = shallowReactive(new Map<Key, symbol>())

  const hasPending = () => pending.size > 0
  const isPending = (key: Key) => pending.has(key)
  const acquire = (key: Key) => {
    if (pending.has(key)) return null
    const token = Symbol()
    pending.set(key, token)
    return () => {
      if (pending.get(key) === token) pending.delete(key)
    }
  }

  return { hasPending, isPending, acquire }
}
