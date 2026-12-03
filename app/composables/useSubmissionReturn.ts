import { computed, reactive, toValue, watch } from 'vue'
import type { MaybeRefOrGetter } from 'vue'
import type { ActionContext } from './useActionContext'
import { useModalSession } from './useModalSession'

export const useSubmissionReturn = (options: { context: ActionContext; eligible: MaybeRefOrGetter<boolean> }) => {
  const { context } = options
  const session = useModalSession()
  const draft = reactive({ description: '' })
  const eligible = computed(() => toValue(options.eligible))

  const close = () => {
    session.isOpen.value = false
    draft.description = ''
  }
  watch(context.version, close, { flush: 'sync' })

  const open = () => {
    if (!session.isOpen.value && eligible.value && context.capture()?.canDispatch()) session.isOpen.value = true
  }

  return { session, draft, context, eligible, open, close }
}
