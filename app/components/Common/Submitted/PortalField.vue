<script setup lang="ts">
import { computed } from 'vue'
import { decodeSubmittedAnswer, submittedCurrencyPattern, submissionLabel, submissionRecord, submissionRecords } from '~/utils/submitted-application'
import type { SubmittedField } from '~/utils/submitted-application'
import PortalGrantRows from './PortalGrantRows.vue'
import PortalStructuredField from './PortalStructuredField.vue'

const { field, label, value } = defineProps<{ field: SubmittedField; label: string; value: string }>()
const emit = defineEmits<{ change: [value: string] }>()
const { t, locale } = useI18n()
const question = computed(() => field.question)
const type = computed(() => question.value.type)
const currencyLabel = computed(() => typeof question.value.currency === 'string' ? `${label} (${question.value.currency})` : label)
const currencyValue = computed(() => locale.value.startsWith('fr') && /^-?\d*\.\d*$/.test(value) ? value.replace('.', ',') : value)
const updateCurrency = (next: string) => emit('change', locale.value.startsWith('fr') ? next.replace(',', '.') : next)
const decoded = computed(() => decodeSubmittedAnswer(value))
const rows = computed(() => submissionRecords(decoded.value))
const selected = computed(() => Array.isArray(decoded.value) ? decoded.value : [])
const columns = computed(() => submissionRecords(question.value.columns))
const options = computed(() => submissionRecords(question.value.options).flatMap(option =>
  typeof option.value === 'string' ? [{ value: option.value, label: submissionLabel(option.label, locale.value, option.value) }] : []))
const optionPrefix = 'choice:'
const noSelection = 'none'
const selectOptions = computed(() => [
  ...(question.value.required === true ? [] : [{ value: noSelection, label: t('submitted_application.none') }]),
  ...options.value.map(option => ({ ...option, value: optionPrefix + option.value }))
])
const selectValue = computed(() => value ? optionPrefix + value : undefined)
const select = (choice: string | undefined) => emit('change', choice?.startsWith(optionPrefix) ? choice.slice(optionPrefix.length) : '')
const limit = computed(() => Number(question.value.maxRows ?? question.value.maxItems ?? 0))
const scalarInput = computed(() => type.value === 'date' || type.value === 'email' ? type.value : 'text')
const serialize = (next: unknown) => emit('change', JSON.stringify(next))
const updateRows = (index: number, next: object) => serialize(rows.value.map((row, position) => position === index ? { ...row, ...next } : row))
const addRow = () => serialize([...rows.value, {
  id: `r_${crypto.randomUUID().replaceAll('-', '_')}`,
  ...(type.value === 'table' ? { cells: {} } : { value: '' })
}])
const toggle = (choice: string, checked: boolean) => serialize(checked
  ? [...selected.value, choice]
  : selected.value.filter(item => item !== choice))
const columnName = (column: Record<string, unknown>) => submissionLabel(column.label, locale.value, String(column.id))
</script>

<template>
  <PortalGrantRows v-if="type === 'budget' || type === 'activities'" :label="label" :type="type" :config="submissionRecord(question.config)" :value="value" @change="emit('change', $event)" />
  <PortalStructuredField
    v-else-if="type === 'address' || type === 'contact'"
    :kind="type" :label="label" :hint="submissionLabel(question.hint, locale)"
    :required="question.required === true" :value="value" @change="emit('change', $event)" />
  <UFormField
    v-else-if="type === 'currency'" data-field-exclude="Question and label are supplied by the pinned Portal form."
    :label="currencyLabel" :required="question.required === true"
    :description="submissionLabel(question.hint, locale) || undefined"
    :error="value && !submittedCurrencyPattern.test(value) ? t('validation.invalid_number') : undefined">
    <UInput class="w-full" :model-value="currencyValue" inputmode="decimal" @update:model-value="updateCurrency" />
  </UFormField>
  <fieldset v-else-if="type === 'checkboxes' || type === 'multiselect'" class="min-w-0 space-y-2">
    <legend class="mb-2 font-medium">
      {{ label }}
    </legend>
    <UCheckbox
      v-for="option in options" :key="option.value"
      :required="false"
      data-field-exclude="Choice and label are supplied by the pinned Portal form."
      :label="option.label"
      :model-value="selected.includes(option.value)"
      @update:model-value="toggle(option.value, $event === true)" />
  </fieldset>
  <fieldset v-else-if="type === 'list' || type === 'table'" class="min-w-0 space-y-3">
    <legend class="mb-2 font-medium">
      {{ label }}
    </legend>
    <fieldset v-for="(row, index) in rows" :key="String(row.id)" class="min-w-0 space-y-2 rounded-md border border-default p-3">
      <legend class="px-1">
        {{ t('submitted_application.entry') }} {{ index + 1 }}
      </legend>
      <div v-if="type === 'table'" class="grid gap-3 sm:grid-cols-2">
        <UFormField v-for="column in columns" :key="String(column.id)" data-field-exclude="Question and label are supplied by the pinned Portal form." :label="columnName(column)" :required="column.required === true">
          <UInput
            class="w-full"
            :model-value="String(submissionRecord(row.cells)[String(column.id)] ?? '')"
            :type="column.type === 'date' ? 'date' : 'text'"
            :inputmode="column.type === 'number' ? 'decimal' : undefined"
            @update:model-value="updateRows(index, { cells: { ...submissionRecord(row.cells), [String(column.id)]: $event } })" />
        </UFormField>
      </div>
      <UFormField v-else-if="type === 'list'" data-field-exclude="Question and label are supplied by the pinned Portal form." :label="`${label} ${index + 1}`" required>
        <UInput class="w-full" :model-value="String(row.value ?? '')" @update:model-value="updateRows(index, { value: $event })" />
      </UFormField>
      <UButton v-if="!field.fixedRows" type="button" variant="outline" color="neutral" :label="t('common.remove')" @click="serialize(rows.filter((_, position) => index !== position))" />
    </fieldset>
    <UButton v-if="!field.fixedRows" type="button" variant="outline" :disabled="limit > 0 && rows.length >= limit" :label="t('submitted_application.add_entry')" @click="addRow" />
  </fieldset>
  <UFormField v-else data-field-exclude="Question and label are supplied by the pinned Portal form." :label="label" :required="question.required === true" :description="submissionLabel(question.hint, locale) || undefined">
    <USelect v-if="type === 'select'" class="w-full" :model-value="selectValue" :items="selectOptions" @update:model-value="select" />
    <UTextarea v-else-if="type === 'textarea'" class="w-full" :model-value="value" :maxlength="Number(question.maxLength) || undefined" @update:model-value="emit('change', $event)" />
    <UInput v-else class="w-full" :model-value="value" :type="scalarInput" :inputmode="type === 'number' ? 'decimal' : undefined" :maxlength="Number(question.maxLength) || undefined" @update:model-value="emit('change', $event)" />
  </UFormField>
</template>
