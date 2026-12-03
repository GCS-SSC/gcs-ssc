import { computed, toValue } from 'vue'
import type { MaybeRefOrGetter } from 'vue'
import type { CorrectionDetail } from '~~/shared/types/correction'
import { getClientRequestUrl } from '~/utils/client-request-url'
import { throwFetchResponseError } from '~/utils/fetch-error'
import { useResourceRequest } from '~/composables/useResourceRequest'

export const useCorrectionDetail = (agreementId: MaybeRefOrGetter<string>, correctionId: MaybeRefOrGetter<string>) => {
  const identity = computed(() => `${toValue(agreementId)}:${toValue(correctionId)}`)
  return useResourceRequest<CorrectionDetail>({
    identity,
    load: async signal => {
      const expectedParent = toValue(agreementId)
      const expectedId = toValue(correctionId)
      const response = await fetch(getClientRequestUrl(`/api/corrections/${expectedId}`), { signal })
      if (!response.ok) await throwFetchResponseError(response)
      const detail = await response.json() as CorrectionDetail
      if (detail.egcs_fc_fundingagreement !== expectedParent || detail.id !== expectedId) throw new Error('Correction route containment failed')
      return detail
    }
  })
}
