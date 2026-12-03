<script setup lang="ts">
import { computed } from 'vue'
import { decodeSubmittedAnswer, submissionLabel, submissionRecord, submissionRecords } from '~/utils/submitted-application'

type Row = Record<string, unknown>
const { type, label, config, value } = defineProps<{ type: 'budget' | 'activities'; label: string; config: Row; value: string }>()
const emit = defineEmits<{ change: [value: string] }>()
const { t, locale } = useI18n()
const budget = computed(() => type === 'budget')
const data = computed(() => submissionRecord(decodeSubmittedAnswer(value)))
const rows = computed(() => submissionRecords(data.value.rows))
const options = (key: string) => submissionRecords(config[key]).flatMap(option =>
  typeof option.id === 'string' ? [{ value: option.id, label: submissionLabel(option.label, locale.value, option.id) }] : [])
const currencies = computed(() => Array.isArray(config.currencies) ? config.currencies.filter(item => typeof item === 'string') : [])
const textFields = computed(() => budget.value
  ? [{ key: 'subsection', label: 'subsection' }, { key: 'description', label: 'description' }, { key: 'totalCost', label: 'total_cost' }, { key: 'programFunding', label: 'program_funding' }, { key: 'percentage', label: 'percentage' }]
  : [{ key: 'startDate', label: 'start_date' }, { key: 'endDate', label: 'end_date' }])
const choiceFields = computed(() => budget.value
  ? [{ key: 'fiscalYearId', label: 'fiscal_year', options: options('fiscalYears') }, { key: 'costItemId', label: 'cost_item', options: options('costItems') }, { key: 'currency', label: 'currency', options: currencies.value.map(value => ({ value, label: value })) }]
  : [{ key: 'outcomeIds', label: 'outcomes', options: options('outcomes') }, { key: 'responsiblePartyIds', label: 'responsible_parties', options: options('responsibleParties') }])
const bilingualFields = [{ key: 'name', label: 'name' }, { key: 'description', label: 'description' }, { key: 'expectedResults', label: 'expected_results' }]
const languages = ['en', 'fr']
const emptyPair = () => ({ en: '', fr: '' })
const rowId = () => `r_${crypto.randomUUID().replaceAll('-', '_')}`
const save = (next: Row[]) => emit('change', JSON.stringify({ version: 1, rows: next }))
const update = (index: number, values: Row) => save(rows.value.map((row, i) => i === index ? { ...row, ...values } : row))
const add = () => save([...rows.value, budget.value
  ? { id: rowId(), fiscalYearId: '', costItemId: '', currency: currencies.value[0] ?? '', subsection: '', description: '', totalCost: '', programFunding: '', percentage: '', otherFunding: [] }
  : { id: rowId(), name: emptyPair(), description: emptyPair(), expectedResults: emptyPair(), startDate: '', endDate: '', outcomeIds: [], responsiblePartyIds: [] }])
const fundingRows = (row: Row) => submissionRecords(row.otherFunding)
const updateFunding = (row: Row, index: number, fundingIndex: number, values: Row) =>
  update(index, { otherFunding: fundingRows(row).map((entry, i) => fundingIndex === i ? { ...entry, ...values } : entry) })
const activityChoices = (value: unknown) => Array.isArray(value) ? value.filter(item => typeof item === 'string') : []
const lockedAmount = (row: Row, key: string) => {
  const costItem = submissionRecords(config.costItems).find(item => item.id === row.costItemId)
  const calculation = submissionRecord(costItem?.calculation)
  if (key === 'programFunding') return calculation.mode === 'category' || calculation.mode === 'all_other'
  if (key === 'percentage') return calculation.allowOverride !== true
  return false
}
</script>

<template>
  <fieldset class="min-w-0 space-y-3">
    <legend class="mb-2 font-medium">
      {{ label }}
    </legend>
    <fieldset v-for="(row, index) in rows" :key="String(row.id)" class="min-w-0 space-y-4 rounded-md border border-default p-3">
      <legend class="px-1">
        {{ t('submitted_application.entry') }} {{ index + 1 }}
      </legend>
      <div class="grid min-w-0 gap-3 sm:grid-cols-2">
        <UFormField v-for="choice in choiceFields" :key="choice.key" data-field-exclude="Question and label are supplied by the pinned Portal form." :label="t(`submitted_application.${choice.label}`)" :required="budget || (choice.key === 'outcomeIds' ? config.requireOutcomes === true : config.requireResponsibleParties === true)">
          <USelect v-if="budget" class="w-full" :model-value="String(row[choice.key] ?? '')" :items="choice.options" @update:model-value="update(index, { [choice.key]: $event })" />
          <USelectMenu v-else class="w-full" multiple value-key="value" :model-value="activityChoices(row[choice.key])" :items="choice.options" @update:model-value="update(index, { [choice.key]: $event })" />
        </UFormField>
        <UFormField v-for="item in textFields" :key="item.key" data-field-exclude="Question and label are supplied by the pinned Portal form." :label="t(`submitted_application.${item.label}`)" :required="!budget || item.key === 'totalCost' || item.key === 'programFunding'">
          <UInput class="w-full" :type="budget ? 'text' : 'date'" :model-value="String(row[item.key] ?? '')" :readonly="budget && lockedAmount(row, item.key)" @update:model-value="update(index, { [item.key]: $event })" />
        </UFormField>
        <template v-if="!budget">
          <template v-for="item in bilingualFields" :key="item.key">
            <UFormField v-for="language in languages" :key="language" data-field-exclude="Question and label are supplied by the pinned Portal form." :label="t(`submitted_application.${item.label}`) + ' (' + language.toUpperCase() + ')'" :required="config.bilingual === true">
              <UTextarea class="w-full" :model-value="String(submissionRecord(row[item.key])[language] ?? '')" @update:model-value="update(index, { [item.key]: { ...submissionRecord(row[item.key]), [language]: $event } })" />
            </UFormField>
          </template>
        </template>
      </div>
      <template v-if="budget">
        <fieldset v-for="(funding, fundingIndex) in fundingRows(row)" :key="String(funding.id)" class="min-w-0 space-y-3 rounded-md border border-default p-3">
          <legend class="px-1">
            {{ t('submitted_application.other_funding') }} {{ fundingIndex + 1 }}
          </legend>
          <div class="grid gap-3 sm:grid-cols-2">
            <UFormField data-field-exclude="Question and label are supplied by the pinned Portal form." :label="t('submitted_application.funding_source')" required>
              <USelect class="w-full" :model-value="String(funding.subtypeId ?? '')" :items="options('fundingSubtypes')" @update:model-value="updateFunding(row, index, fundingIndex, { subtypeId: $event })" />
            </UFormField>
            <UFormField data-field-exclude="Question and label are supplied by the pinned Portal form." :label="t('submitted_application.amount')" required>
              <UInput class="w-full" inputmode="decimal" :model-value="String(funding.amount ?? '')" @update:model-value="updateFunding(row, index, fundingIndex, { amount: $event })" />
            </UFormField>
            <UFormField v-for="language in languages" :key="language" data-field-exclude="Question and label are supplied by the pinned Portal form." :label="t('submitted_application.description') + ' (' + language.toUpperCase() + ')'" :required="false">
              <UTextarea class="w-full" :model-value="String(submissionRecord(funding.description)[language] ?? '')" @update:model-value="updateFunding(row, index, fundingIndex, { description: { ...submissionRecord(funding.description), [language]: $event } })" />
            </UFormField>
          </div>
          <UButton type="button" color="neutral" variant="outline" :label="t('common.remove')" @click="update(index, { otherFunding: fundingRows(row).filter((_, i) => i !== fundingIndex) })" />
        </fieldset>
        <UButton v-if="options('fundingSubtypes').length" type="button" variant="outline" :disabled="fundingRows(row).length >= 50" :label="t('submitted_application.add_funding')" @click="update(index, { otherFunding: [...fundingRows(row), { id: rowId(), subtypeId: '', amount: '', description: emptyPair() }] })" />
      </template>
      <div>
        <UButton type="button" color="neutral" variant="outline" :label="t('common.remove')" @click="save(rows.filter((_, i) => i !== index))" />
      </div>
    </fieldset>
    <UButton type="button" variant="outline" :disabled="rows.length >= Number(config.maxRows)" :label="t('submitted_application.add_entry')" @click="add" />
  </fieldset>
</template>
