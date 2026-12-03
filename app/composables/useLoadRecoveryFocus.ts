import { nextTick, ref } from 'vue'
import type { Ref } from 'vue'

export const useLoadRecoveryFocus = () => {
  const recoveryFocusTarget: Ref<HTMLElement | null> = ref(null)

  const focusRecoveredContent = async () => {
    await nextTick()
    recoveryFocusTarget.value?.focus({ preventScroll: true })
  }

  return {
    recoveryFocusTarget,
    focusRecoveredContent
  }
}
