<script setup lang="ts">
import { FetchError } from 'ofetch'
import CommonCorrespondence from '~/components/Common/Correspondence.vue'
import { useCorrespondence } from '~/composables/useCorrespondence'
import type { CorrespondenceCommand } from '~/composables/useCorrespondence'
import type { CorrespondenceEntry, CorrespondenceOverview, CorrespondenceThread } from '~~/shared/types/correspondence'

const { endpoint, active } = defineProps<{
  endpoint: string
  active: boolean
}>()

const { t, locale } = useI18n()
const requestFetch = useRequestFetch()
const url = computed(() => endpoint)

const discardsOverview = (error: unknown) => error instanceof FetchError && [401, 403, 404].includes(error.statusCode ?? 0)
const invalidatesOverview = (error: unknown) => discardsOverview(error)
  || (error instanceof FetchError && error.statusCode === 409 && error.data?.data?.code !== 'AGREEMENT_REQUEST_REPLAY_CONFLICT')

const write = (base: string, command: CorrespondenceCommand) => {
  if (command.kind === 'thread') {
    return requestFetch<{ threadId: string }>(`${base}/${command.threadId}`, { method: 'PATCH', body: command.input })
  }
  if (command.kind === 'edit') {
    return requestFetch<{ threadId: string }>(`${base}/${command.threadId}/entries/${command.entryId}`, { method: 'PATCH', body: command.input })
  }
  const body = new FormData()
  body.append('data', JSON.stringify({ ...command.input, clientRequestId: command.clientRequestId }))
  for (const file of command.files) body.append('file', file)
  const path = command.kind === 'start' ? base : `${base}/${command.threadId}/entries`
  return requestFetch<{ threadId: string }>(path, { method: 'POST', body })
}
const correspondence = useCorrespondence({
  target: url,
  active: () => active,
  locale,
  load: (target, signal) => requestFetch<CorrespondenceOverview & { proponentId?: string; externalExchange?: { enabled: boolean } }>(target, { signal }),
  write,
  discardsOverview,
  invalidatesOverview
})
const contactsUrl = computed(() => {
  const proponentId = correspondence.data.value?.proponentId
  return proponentId ? `/api/applicant-recipients/${proponentId}/contacts` : ''
})
const attachmentUrl = (thread: CorrespondenceThread, entry: CorrespondenceEntry, attachmentId: string) =>
  `${url.value}/${thread.id}/entries/${entry.id}/attachments/${attachmentId}`
</script>

<template>
  <div class="min-w-0 space-y-4">
    <CommonNotice v-if="correspondence.data.value?.externalExchange?.enabled === false" tone="warning" :title="t('funding_case_intake.external_exchange_unavailable')" />
    <CommonCorrespondence
      :correspondence="correspondence"
      :attachment-url="attachmentUrl"
      :contacts-url="contactsUrl"
      :internal-only="correspondence.data.value?.externalExchange?.enabled === false" />
  </div>
</template>
