import { isRef, toValue } from 'vue'
import type { FetchError } from 'ofetch'
import type { ComputedRef, MaybeRefOrGetter, Ref } from 'vue'
import type { TransferPaymentOutcomeItem } from '~~/shared/types/schemas'
import type { TransferPaymentOutcomeRow } from '~~/shared/types/transfer-payment-ui'

type OutcomeSelectionOptions = {
  programId: MaybeRefOrGetter<string>
  outcomesRefreshKey?: Ref<number> | number
  initialOutcomeId?: string
}

export const useOutcomeSelection = async ({
  programId,
  outcomesRefreshKey = 0,
  initialOutcomeId = 'all'
}: OutcomeSelectionOptions) => {
  const refreshKeyRef: Ref<number> = isRef(outcomesRefreshKey) ? outcomesRefreshKey : ref(outcomesRefreshKey)

  const {
    data: outcomesResponse,
    refresh: refreshOutcomes
  } = useFetch<{ items: TransferPaymentOutcomeRow[] }, FetchError, string>(
    () => `/api/transfer-payments/${toValue(programId)}/outcomes`,
    {
      query: {
        page: 1,
        limit: 100
      }
    }
  )

  watch(refreshKeyRef, () => {
    void refreshOutcomes()
  })

  const outcomes: ComputedRef<TransferPaymentOutcomeItem[]> = computed(() =>
    (outcomesResponse.value?.items || []).filter(item => String(item.egcs_tp_transferpaymentprofile) === toValue(programId))
  )

  const selectedOutcomeId: Ref<string> = ref(initialOutcomeId)

  watch(() => toValue(programId), () => {
    selectedOutcomeId.value = 'all'
  }, { flush: 'sync' })

  watch(
    outcomes,
    items => {
      if (!selectedOutcomeId.value) {
        selectedOutcomeId.value = 'all'
        return
      }
      if (selectedOutcomeId.value !== 'all') {
        const stillExists = items?.some(item => String(item.id) === String(selectedOutcomeId.value))
        if (!stillExists) {
          selectedOutcomeId.value = 'all'
        }
      }
    },
    { immediate: true }
  )

  const outcomeSelectionEnabled: ComputedRef<boolean> = computed(() => selectedOutcomeId.value !== '')

  return {
    outcomes,
    selectedOutcomeId,
    outcomeSelectionEnabled,
    refreshOutcomes
  }
}
