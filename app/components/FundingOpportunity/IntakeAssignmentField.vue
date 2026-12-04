<script setup lang="ts">
import type { OpportunityForm } from './OpportunityModal.vue'

const { opportunityId, pending } = defineProps<{ opportunityId: string; pending: boolean }>()
const assignment = defineModel<OpportunityForm['intakeAssignment']>()
const { t } = useI18n()
const { getBilingualValue } = useBilingualValue()
const optionsUrl = computed(() => `/api/funding-opportunities/${opportunityId}/lookups/intake-assignment`)
const assignmentOptions = useFetch<{
  groups: Array<{ id: string; name_en: string; name_fr: string }>
  users: Array<{ id: string; name: string }>
}>(optionsUrl)
const assignmentItems = computed(() => {
  const { groups = [], users = [] } = assignmentOptions.data.value ?? {}
  const options = [
    { value: 'none', label: t('funding_opportunity.intake_assignment_none') },
    ...groups.map(group => ({ value: `group:${group.id}`, label: t('funding_opportunity.intake_assignment_group', {
      name: getBilingualValue(group, 'name', group.id)
    }) })),
    ...users.map(user => ({ value: `user:${user.id}`, label: t('funding_opportunity.intake_assignment_user', { name: user.name }) }))
  ]
  const current = assignment.value
  if (current && !options.some(option => option.value === `${current.kind}:${current.id}`)) {
    options.push({ value: `${current.kind}:${current.id}`, label: t('funding_opportunity.intake_assignment_unavailable') })
  }
  return options
})
const assignmentValue = computed({
  get: () => assignment.value ? `${assignment.value.kind}:${assignment.value.id}` : 'none',
  set: (value: string) => {
    const [kind, id] = value.split(':')
    assignment.value = id && (kind === 'group' || kind === 'user') ? { kind, id } : null
  }
})
</script>

<template>
  <UFormField
    :label="t('funding_opportunity.intake_assignment')"
    :description="t('funding_opportunity.intake_assignment_description')" name="intakeAssignment" :required="false" data-ui-target="funding-opportunity.opportunity-modal.intake-assignment"
    :error="assignmentOptions.error.value ? t('common.resource_table_load_failed') : undefined">
    <USelectMenu
      v-model="assignmentValue" :items="assignmentItems" value-key="value" class="w-full"
      :loading="assignmentOptions.status.value === 'pending'"
      :disabled="pending || assignmentOptions.status.value !== 'success'" />
    <UButton v-if="assignmentOptions.error.value" variant="link" :label="t('common.retry')" @click="assignmentOptions.execute()" />
  </UFormField>
</template>
