<script setup lang="ts">
import { computed, nextTick, onScopeDispose, ref, shallowRef, watch } from 'vue'
import CommonSubmittedApplication from '~/components/Common/Submitted/Application.vue'
import { useJsonRequest } from '~/composables/useJsonRequest'
import { AppFetchResponseError } from '~/utils/fetch-error'
import { submissionItemId, submissionRecord, submittedPayload } from '~/utils/submitted-application'
import type { SubmittedField } from '~/utils/submitted-application'
import { useActionContext } from '~/composables/useActionContext'

const { intakeId, application, original, externalSourceId, revision, workingAnswersVersion, canEdit, refresh } = defineProps<{
  intakeId: string
  application: unknown
  original: unknown
  externalSourceId: string | null
  revision?: number | null
  workingAnswersVersion: string | null
  canEdit: boolean
  refresh: () => Promise<void>
}>()

const { t } = useI18n()
const toast = useLocalizedToast()
const { showError } = useApiErrorToast()
const { saveJson } = useJsonRequest()
type ChangedAnswer = { itemId: string; key: string; value: string }
type Draft = {
  intakeId: string
  revision: number
  workingAnswersVersion: string
  application: unknown
  changes: Map<string, ChangedAnswer>
}
const draft = shallowRef<Draft | null>(null)
const saving = ref(false)
const stale = ref(false)
const refreshRequired = ref(false)
const failed = ref(false)
const editor = ref<HTMLFormElement | null>(null)
const startButton = ref<HTMLDivElement | null>(null)
const hasPinnedItems = computed(() => {
  const items = submittedPayload(application).items
  return Array.isArray(items) && items.some(item => submissionItemId(submissionRecord(item)) !== null)
})
const allowed = computed(() => canEdit && typeof revision === 'number' && !!workingAnswersVersion && hasPinnedItems.value)
const context = useActionContext({ identity: [() => intakeId], authority: allowed })
watch(context.version, () => {
  draft.value = null
}, { flush: 'sync' })
let live = true
onScopeDispose(() => {
  live = false
})
const fieldId = (field: SubmittedField) => JSON.stringify([field.itemId, field.key])
const edit = computed(() => draft.value
  ? {
      value: (field: SubmittedField) => draft.value?.changes.get(fieldId(field))?.value ?? field.value,
      change: (field: SubmittedField, value: string) => {
        if (!draft.value || saving.value || !allowed.value || stale.value) return
        const changes = new Map(draft.value.changes)
        const key = fieldId(field)
        if (value === field.value) changes.delete(key)
        else changes.set(key, { itemId: field.itemId, key: field.key, value })
        draft.value = { ...draft.value, changes }
      }
    }
  : undefined)

watch([() => revision, () => workingAnswersVersion], () => {
  const current = draft.value
  if (current && (current.revision !== revision || current.workingAnswersVersion !== workingAnswersVersion)) stale.value = true
}, { flush: 'sync' })

const start = async () => {
  if (!allowed.value || !revision || !workingAnswersVersion || refreshRequired.value) return
  failed.value = false
  stale.value = false
  draft.value = { intakeId, revision, workingAnswersVersion, application, changes: new Map() }
  await nextTick()
  editor.value?.querySelector<HTMLElement>('input, textarea, [role="combobox"], button:not([disabled])')?.focus()
}
const close = async () => {
  draft.value = null
  stale.value = false
  failed.value = false
  await nextTick()
  startButton.value?.querySelector('button')?.focus()
}
const reload = async () => {
  try {
    await refresh()
    if (!live) return
    refreshRequired.value = false
    await close()
  } catch (error: unknown) {
    if (live) showError(error)
  }
}
const save = async () => {
  const submitted = draft.value
  const operation = context.capture()
  if (!submitted || !operation?.canDispatch() || stale.value || saving.value || !submitted.changes.size) return
  saving.value = true
  failed.value = false
  try {
    const envelope = submissionRecord(submitted.application)
    const source = submittedPayload(envelope)
    if (!Array.isArray(source.items)) return
    const items = source.items.map(item => {
      const record = submissionRecord(item)
      const itemId = submissionItemId(record)
      const changes = [...submitted.changes.values()].filter(answer => answer.itemId === itemId)
      if (!changes.length) return item
      return { ...record, answers: { ...submissionRecord(record.answers), ...Object.fromEntries(changes.map(answer => [answer.key, answer.value])) } }
    })
    const working = { ...source, items }
    await saveJson(`/api/funding-case-intakes/${submitted.intakeId}`, 'PATCH', {
      expectedRevision: submitted.revision,
      expectedWorkingAnswersVersion: submitted.workingAnswersVersion,
      egcs_fi_application: source === envelope ? working : { ...envelope, payload: working }
    })
    if (operation.isCurrent()) refreshRequired.value = true
    try {
      await refresh()
    } catch (error: unknown) {
      if (operation.isCurrent()) showError(error)
      return
    }
    if (!operation.isCurrent()) return
    refreshRequired.value = false
    await close()
    if (operation.isCurrent()) toast.add({ title: toast.localized('common.success'), description: toast.localized('submitted_application.saved'), color: 'success' })
  } catch (error: unknown) {
    if (!operation.isCurrent()) return
    stale.value = error instanceof AppFetchResponseError && error.response.status === 409
    failed.value = !stale.value
    if (failed.value) showError(error)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="min-w-0 space-y-5">
    <div v-if="allowed && !draft" ref="startButton" class="flex justify-end">
      <UButton :label="t('submitted_application.edit')" :disabled="refreshRequired" @click="start" />
    </div>
    <CommonNotice v-if="stale || refreshRequired" tone="warning" :title="t(stale ? 'submitted_application.stale' : 'submitted_application.readback')">
      <template #actions>
        <UButton type="button" :label="t('common.retry')" :disabled="saving" @click="reload" />
      </template>
    </CommonNotice>
    <p v-if="failed" role="alert" class="text-sm text-error">
      {{ t('submitted_application.save_failed') }}
    </p>
    <form v-if="edit && draft" ref="editor" novalidate class="min-w-0" data-field-exclude="Portal-defined answers are handled by the pinned form definition." @submit.prevent="save">
      <fieldset class="min-w-0 space-y-4" :disabled="saving || stale || refreshRequired">
        <legend class="sr-only">
          {{ t('submitted_application.edit') }}
        </legend>
        <CommonSubmittedApplication :snapshot="draft.application" :external-source-id="externalSourceId" :edit="edit" />
        <div class="flex flex-wrap justify-end gap-2">
          <UButton type="button" variant="outline" color="neutral" :label="t('common.cancel')" @click="close" />
          <CommonSaveButton :label="t('common.save')" :disabled="draft.changes.size === 0" :loading="saving" />
        </div>
      </fieldset>
    </form>
    <CommonSubmittedApplication v-else :snapshot="application ?? original" :external-source-id="externalSourceId" />
    <details v-if="original != null" class="min-w-0 rounded-md border border-default">
      <summary class="cursor-pointer px-4 py-3 font-medium focus-visible:outline-2 focus-visible:outline-primary">
        {{ t('submitted_application.original') }}
      </summary>
      <div class="min-w-0 border-t border-default p-4">
        <CommonSubmittedApplication :snapshot="original" :external-source-id="externalSourceId" original />
      </div>
    </details>
  </div>
</template>
