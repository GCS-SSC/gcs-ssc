<script setup lang="ts">
import AgreementSubmissionReturnDialog from '~/components/Agreement/Submission/ReturnDialog.vue'
import { useActionContext } from '~/composables/useActionContext'
import { useJsonRequest } from '~/composables/useJsonRequest'
import { useSubmissionReturn } from '~/composables/useSubmissionReturn'

const { intakeId, revision, allowed, refresh } = defineProps<{
  intakeId: string
  revision: number
  allowed: boolean
  refresh: () => Promise<void>
}>()

const { t } = useI18n()
const { showError } = useApiErrorToast()
const toast = useLocalizedToast()
const { saveJson } = useJsonRequest()
const saving = ref(false)
const context = useActionContext({ identity: [() => intakeId, () => revision], authority: () => allowed })
const editor = useSubmissionReturn({ context, eligible: () => !saving.value })
const submit = async (reason: string) => {
  const operation = context.capture()
  if (!operation?.canDispatch() || saving.value || !reason || reason.length > 4000) return
  const session = editor.session.captureSession()
  const target = intakeId
  saving.value = true
  try {
    await saveJson(`/api/funding-case-intakes/${target}/return`, 'POST', { expectedRevision: revision, reason })
    if (operation.isCurrent() && editor.session.isCurrentSession(session)) {
      editor.close()
      toast.add({ title: toast.localized('common.success'), description: toast.localized('funding_case_intake.return_saved'), color: 'success' })
    }
    await refresh()
  } catch (error: unknown) {
    if (operation.isCurrent()) showError(error)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AgreementSubmissionReturnDialog :editor="editor" :busy="saving" :disabled="!allowed" @confirm="submit">
    <template #trigger>
      <UButton v-if="allowed" color="warning" variant="outline" :label="t('submission.return')" @click="editor.open" />
    </template>
    <p class="text-sm text-muted">
      {{ t('funding_case_intake.return_help') }}
    </p>
    <UFormField
      name="description"
      data-field-exclude="The Intake return reason belongs to the case action."
      :label="t('funding_case_intake.return_reason')"
      required>
      <UTextarea v-model="editor.draft.description" required :maxlength="4000" class="w-full" />
    </UFormField>
  </AgreementSubmissionReturnDialog>
</template>
