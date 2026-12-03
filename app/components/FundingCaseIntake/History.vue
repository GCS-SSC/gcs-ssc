<script setup lang="ts">
import CommonSubmissionHistory from '~/components/Common/Submission/History.vue'
import { submissionRecord } from '~/utils/submitted-application'
import CommonSubmittedApplication from '~/components/Common/Submitted/Application.vue'
import type { IntakeHistory, IntakeHistoryEvent } from '~~/shared/types/intake-correspondence'

const { intakeId, original, revisions } = defineProps<{
  intakeId: string
  original: unknown
  revisions?: Record<string, unknown>
}>()
const { t, locale } = useI18n()
const { data, error, status, refresh } = await useFetch<IntakeHistory>(() => `/api/funding-case-intakes/${intakeId}/history`, { lazy: true })
const statusName = (status: Extract<IntakeHistoryEvent, { kind: 'status_changed' }>['nextStatus']) =>
  locale.value === 'fr' ? status.nameFr : status.nameEn
const timeline = computed(() => (data.value?.events ?? []).flatMap(event => {
  if (!event.occurredAt) return []
  const id = 'sourceSubmissionId' in event
    ? event.revision ?? event.sourceSubmissionId
    : 'entryId' in event ? event.entryId : event.id
  return [{
    id: `${event.kind}-${id}`,
    title: t(`funding_case_intake.history_${event.kind}`),
    datetime: event.occurredAt,
    actor: '',
    description: event.kind === 'status_changed'
      ? t('funding_case_intake.history_status_change', { previous: statusName(event.previousStatus), next: statusName(event.nextStatus) })
      : event.kind === 'returned' ? event.description : undefined
  }]
}))
const snapshots = computed(() => (data.value?.events ?? []).flatMap(event => {
  if (!('sourceSubmissionId' in event)) return []
  const record = submissionRecord(revisions?.[String(event.revision)])
  const snapshot = record.sourceExport ?? (event.kind === 'submission' ? original : null)
  return snapshot ? [{ id: String(event.revision ?? event.sourceSubmissionId), revision: event.revision ?? 0, snapshot }] : []
}).sort((left, right) => left.revision - right.revision))
</script>

<template>
  <CommonErrorNotice v-if="error" :title="t('common.resource_table_load_failed')">
    <template #actions>
      <UButton :label="t('common.retry')" @click="() => refresh()" />
    </template>
  </CommonErrorNotice>
  <p v-else-if="status === 'pending'" role="status">
    {{ t('common.loading_records') }}
  </p>
  <p v-else-if="!timeline.length && !snapshots.length" class="text-muted">
    {{ t('funding_case_intake.history_empty') }}
  </p>
  <CommonSubmissionHistory
    v-else
    :events="timeline"
    :snapshots="snapshots"
    :snapshot-label="(snapshot, index) => t('funding_case_intake.history_version', { version: snapshot.revision || index + 1 })">
    <template #comparison="{ before, after }">
      <div class="grid min-w-0 gap-4 xl:grid-cols-2">
        <section v-for="item in [{ key: 'before', record: before }, { key: 'after', record: after }]" :key="item.key" class="min-w-0">
          <h5 class="font-medium">
            {{ t(`submission.${item.key}`) }}
          </h5>
          <CommonSubmittedApplication :snapshot="item.record.snapshot" :show-header="false" />
        </section>
      </div>
    </template>
    <template #snapshot="{ snapshot }">
      <CommonSubmittedApplication :snapshot="snapshot.snapshot" :show-header="false" />
    </template>
  </CommonSubmissionHistory>
</template>
