<script setup lang="ts">
import { watch } from 'vue'
import IntakeAssignmentField from './IntakeAssignmentField.vue'
import { useModalSession } from '~/composables/useModalSession'
import type { ActionContext } from '~/composables/useActionContext'
import { useFormSession } from '~/composables/useFormSession'
import { FundingOpportunityFormSchema } from '~~/shared/types/schemas'

export interface OpportunityForm {
  id?: string
  program_id?: string
  intakeAssignment?: { kind: 'group' | 'user'; id: string } | null
  egcs_fo_transferpaymentstreams: string[]
  egcs_fo_datestart?: string
  egcs_fo_dateend?: string
  egcs_fo_name_en?: string
  egcs_fo_name_fr?: string
  egcs_fo_objective_en?: string
  egcs_fo_objective_fr?: string
  egcs_fo_applicationschema: Record<string, unknown> | null
}

const { pending = false, actionContext, canConfigureAssignment = false } = defineProps<{ pending?: boolean; actionContext: ActionContext; canConfigureAssignment?: boolean }>()
const open = defineModel<boolean>('open', { default: false })
const state = defineModel<OpportunityForm>('state', { required: true })
const emit = defineEmits<{ submit: [] }>()
const { t } = useI18n()
const { createValidator } = useZodI18n()
const validate = createValidator(FundingOpportunityFormSchema)
const selectedProgramId = ref<string | undefined>(undefined)

const selectProgram = (programId: string | undefined) => {
  if (state.value.id || selectedProgramId.value === programId) return
  selectedProgramId.value = programId
  state.value.egcs_fo_transferpaymentstreams = []
}

watch(() => state.value, next => {
  selectedProgramId.value = next.program_id
}, { immediate: true })

const modalSession = useModalSession()
watch([open, state], () => {
  modalSession.isOpen.value = false
  modalSession.isOpen.value = open.value
}, { immediate: true, flush: 'sync' })
const formSession = useFormSession({ owner: modalSession, action: { kind: 'remote', context: () => actionContext }, submit: () => {
  if (!pending) emit('submit')
} })
</script>

<template>
  <UModal v-model:open="open" :dismissible="!pending" :close="pending ? false : undefined" :title="t(state.id ? 'funding_opportunity.edit' : 'funding_opportunity.create')" :description="t('common.form_dialog_description')" :ui="{ content: 'sm:max-w-4xl' }" data-field-scope="funding-opportunity.opportunity-modal">
    <template #body>
      <UForm v-if="open" :disabled="pending" :state="state" :validate="validate" class="space-y-5" v-bind="formSession">
        <CommonSection :title="t('funding_opportunity.details')" :grid-cols="1">
          <div class="grid gap-4 md:grid-cols-2">
            <UFormField :label="t('funding_opportunity.program')" required data-ui-target="funding-opportunity.opportunity-modal.funding_opportunity.program">
              <CommonServerLookupSelect :model-value="selectedProgramId" fetch-url="/api/funding-opportunities/lookups/streams" selected-values-query-key="ids" value-key="id" label-en-key="label_en" label-fr-key="label_fr" :query="{ group_by: 'program' }" :disabled="pending || Boolean(state.id)" close-on-select searchable @update:model-value="selectProgram" />
            </UFormField>
            <UFormField :label="t('funding_opportunity.streams')" name="egcs_fo_transferpaymentstreams" required>
              <CommonServerLookupSelect v-if="selectedProgramId" :key="selectedProgramId" v-model:values="state.egcs_fo_transferpaymentstreams" multiple :disabled="pending" fetch-url="/api/funding-opportunities/lookups/streams" selected-values-query-key="ids" value-key="id" label-en-key="label_en" label-fr-key="label_fr" :query="{ program_id: selectedProgramId }" close-on-select searchable />
              <USelectMenu v-else :items="[]" disabled :placeholder="t('funding_opportunity.select_program_first')" />
            </UFormField>
            <UFormField :label="t('funding_opportunity.name_en')" name="egcs_fo_name_en" required>
              <UInput v-model="state.egcs_fo_name_en" :disabled="pending" class="w-full" />
            </UFormField>
            <UFormField :label="t('funding_opportunity.name_fr')" name="egcs_fo_name_fr" required>
              <UInput v-model="state.egcs_fo_name_fr" :disabled="pending" class="w-full" />
            </UFormField>
            <UFormField :label="t('funding_opportunity.start_date')" name="egcs_fo_datestart" required>
              <CommonDatePicker v-model="state.egcs_fo_datestart" :disabled="pending" />
            </UFormField>
            <UFormField :label="t('funding_opportunity.end_date')" name="egcs_fo_dateend" required>
              <CommonDatePicker v-model="state.egcs_fo_dateend" :disabled="pending" />
            </UFormField>
            <UFormField :label="t('funding_opportunity.objective_en')" name="egcs_fo_objective_en" required>
              <CommonTextarea v-model="state.egcs_fo_objective_en" :disabled="pending" :rows="3" />
            </UFormField>
            <UFormField :label="t('funding_opportunity.objective_fr')" name="egcs_fo_objective_fr" required>
              <CommonTextarea v-model="state.egcs_fo_objective_fr" :disabled="pending" :rows="3" />
            </UFormField>
          </div>
        </CommonSection>
        <IntakeAssignmentField
          v-if="state.id && canConfigureAssignment" :key="state.id"
          data-field-exclude="The assignment component declares the field target on its form field."
          v-model="state.intakeAssignment" :opportunity-id="state.id" :pending="pending" />
        <div class="flex justify-end gap-2">
          <UButton :label="t('common.cancel')" color="neutral" variant="ghost" :disabled="pending" @click="open = false" />
          <CommonSaveButton :label="t(state.id ? 'common.update' : 'common.add')" :loading="pending" :disabled="pending" />
        </div>
      </UForm>
    </template>
  </UModal>
</template>
