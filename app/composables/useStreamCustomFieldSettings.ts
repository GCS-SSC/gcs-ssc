import { computed, toValue, watch } from 'vue'
import type { MaybeRefOrGetter } from 'vue'
import { useActionContext } from '~/composables/useActionContext'
import { useCommittedSettlement } from '~/composables/useCommittedSettlement'
import { useConfirmDeleteRequest } from '~/composables/useConfirmDeleteRequest'
import type { DeleteTarget } from '~/composables/useConfirmDeleteRequest'
import { useOperationLane } from '~/composables/useOperationLane'
import { useResourceRequest } from '~/composables/useResourceRequest'
import { getClientRequestUrl } from '~/utils/client-request-url'
import { throwFetchResponseError } from '~/utils/fetch-error'
import type { AgreementCustomFieldSection, AssignedAgencyCustomFieldDefinition } from '~~/shared/types/schemas/agreement-custom-fields'
import type { StreamFieldAssignmentTarget } from '~~/shared/types/database'
import { StreamSubmissionPolicySchema } from '~~/shared/types/schemas/stream-submission-policy'

type StreamFieldCatalog = { items: AssignedAgencyCustomFieldDefinition[]; sections: AgreementCustomFieldSection[] }

export const useStreamCustomFieldSettings = (options: {
  baseUrl: string
  canUpdate: MaybeRefOrGetter<boolean>
  canConfigurePolicy: MaybeRefOrGetter<boolean>
  selected: () => StreamFieldAssignmentTarget | 'policy' | null
}) => {
  const { user, permissionRevision } = useAuth()
  const { confirmDeleteRequest } = useConfirmDeleteRequest()

  const openResource = <T>(
    endpoint: string,
    section: StreamFieldAssignmentTarget | 'policy',
    authority: MaybeRefOrGetter<boolean>,
    decode: (response: Response) => Promise<T>
  ) => {
    const identity = computed(() => JSON.stringify([endpoint, user.value?.id, permissionRevision.value, toValue(authority)]))
    const request = useResourceRequest({
      identity,
      enabled: () => Boolean(user.value?.id),
      trigger: 'refresh',
      load: async signal => {
        const response = await fetch(getClientRequestUrl(endpoint), { signal })
        if (!response.ok) await throwFetchResponseError(response)
        return await decode(response)
      }
    })
    const writes = useOperationLane<string>()
    watch([options.selected, request.status, writes.hasPending], ([selected, status, pending]) => {
      if (selected === section && status === 'idle' && !pending) void request.refresh()
    }, { immediate: true })

    const context = useActionContext({
      identity: [() => endpoint],
      authority,
      eligible: () => request.status.value === 'success'
    })
    const captureCommitted = useCommittedSettlement({
      context,
      settle: async () => await request.refresh()
        ? { kind: 'available' }
        : { kind: 'unavailable', error: request.error.value }
    })
    return { request, identity, captureCommitted, context, writes }
  }

  const fieldCatalog = (target: StreamFieldAssignmentTarget) => {
    const endpoint = `${options.baseUrl}/${target === 'agreement' ? 'custom-fields' : `${target}-custom-fields`}`
    const { request, identity, captureCommitted, context, writes } = openResource<StreamFieldCatalog>(
      endpoint, target, options.canUpdate, response => response.json()
    )
    const remove = async <Row>(path: string, target: DeleteTarget<Row>, shouldProceed: () => boolean) => {
      const operation = context.capture()
      const committed = captureCommitted()
      if (!operation || !committed) return
      const release = writes.acquire(path)
      if (!release) return
      try {
        if (await confirmDeleteRequest(path, {
          operation,
          target: { id: target.id, resolve: target.resolve, eligible: target.eligible },
          shouldProceed
        })) await committed.settle()
      } finally {
        release()
      }
    }
    return { request, identity, captureCommitted, writes, remove }
  }

  const policyEndpoint = `${options.baseUrl}/submission-policy`
  return {
    agreement: fieldCatalog('agreement'),
    activity: fieldCatalog('activity'),
    claim: fieldCatalog('claim'),
    forecast: fieldCatalog('forecast'),
    policy: {
      ...openResource(policyEndpoint, 'policy', options.canConfigurePolicy,
        async response => StreamSubmissionPolicySchema.parse(await response.json())),
      endpoint: policyEndpoint
    }
  }
}

export type StreamCustomFieldCatalog = ReturnType<typeof useStreamCustomFieldSettings>[StreamFieldAssignmentTarget]
export type StreamSubmissionPolicySettings = ReturnType<typeof useStreamCustomFieldSettings>['policy']
