import { toValue } from 'vue'
import type { MaybeRefOrGetter } from 'vue'

export const useFormFieldPath = (prefix: MaybeRefOrGetter<string | undefined> = '') => {
  return (fieldName: string) => {
    const currentPrefix = (toValue(prefix) ?? '').trim()
    return currentPrefix.length > 0 ? `${currentPrefix}.${fieldName}` : fieldName
  }
}
