import { inject, isRef, nextTick, onMounted, onUpdated, ref, useAttrs } from 'vue'
import type { Ref } from 'vue'
import { fieldLabelKey } from '~/utils/form-requirement-context'

type TriggerReference = HTMLElement | Readonly<Ref<HTMLElement | null>>

interface SelectMenuTriggerExpose {
  triggerRef?: TriggerReference | null
}

const readAttribute = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim().length > 0 ? value : undefined

const resolveTrigger = (selectMenu: SelectMenuTriggerExpose | null): HTMLElement | null => {
  const triggerReference = selectMenu?.triggerRef
  if (!triggerReference) return null

  if (isRef(triggerReference)) {
    return triggerReference.value
  }

  return triggerReference
}

export const useSelectMenuTriggerName = (): Ref<SelectMenuTriggerExpose | null> => {
  const attrs = useAttrs()
  const fieldLabelId = inject(fieldLabelKey, undefined)
  const selectMenuRef: Ref<SelectMenuTriggerExpose | null> = ref(null)

  const applyTriggerName = async (): Promise<void> => {
    await nextTick()
    const trigger = resolveTrigger(selectMenuRef.value)
    if (!trigger) return

    trigger.removeAttribute('aria-label')
    trigger.removeAttribute('aria-labelledby')

    const labelledBy = readAttribute(attrs['aria-labelledby']) ?? (readAttribute(attrs['aria-label']) ? undefined : fieldLabelId?.value)
    const label = readAttribute(attrs['aria-label'])
    if (labelledBy) {
      trigger.setAttribute('aria-labelledby', labelledBy)
    } else if (label) {
      trigger.setAttribute('aria-label', label)
    }
  }

  onMounted(() => {
    void applyTriggerName()
  })
  onUpdated(() => {
    void applyTriggerName()
  })

  return selectMenuRef
}
