<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { DateFieldRootProps } from 'reka-ui'
import { parseDate } from '@internationalized/date'
import type { CalendarProps, InputDateProps } from '@nuxt/ui'
import DateInput from './DateInput.vue'
import { createRequiredControl } from '~/utils/required-control'
import { formRequirementKey } from '~/utils/form-requirement-context'

const LocalizedDateInput = createRequiredControl(DateInput, 'segmented')
const { t } = useI18n()

const {
  disabled = false,
  readonly = false,
  minValue,
  maxValue
} = defineProps<{
  disabled?: boolean
  readonly?: boolean
  minValue?: DateFieldRootProps['minValue']
  maxValue?: DateFieldRootProps['maxValue']
}>()

const modelValue = defineModel<string | Date | null | undefined>({ required: true })
const form = inject(formRequirementKey, undefined)
const isInteractionDisabled = computed(() => disabled || Boolean(form?.disabled.value))
const isEditable = computed(() => !isInteractionDisabled.value && !readonly)
const isOpen = ref(false)

const updateOpen = (open: boolean) => {
  if (!open || isEditable.value) isOpen.value = open
}

const normalizeToIsoDate = (value: string | Date | null | undefined): string => {
  if (!value) {
    return ''
  }

  if (typeof value === 'string') {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
    if (!match) return ''
    const candidate = `${match[1]}-${match[2]}-${match[3]}`
    const parsed = new Date(`${candidate}T00:00:00.000Z`)
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === candidate
      ? candidate
      : ''
  }

  if (!Number.isFinite(value.getTime())) return ''

  const year = value.getFullYear().toString()
  const month = String(value.getMonth() + 1).padStart(2, '0')
  const day = String(value.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

type InputCalendarValue = ReturnType<typeof parseDate> | CalendarProps['modelValue'] | InputDateProps['modelValue']

const getInputDateValue = (): InputCalendarValue => {
  const normalized = normalizeToIsoDate(modelValue.value)
  if (!normalized) {
    return undefined
  }

  try {
    return parseDate(normalized)
  } catch {
    return undefined
  }
}

const setInputDateValue = (value: InputCalendarValue) => {
  const nextValue = value ? normalizeToIsoDate(value.toString()) : ''
  modelValue.value = nextValue || null
}

const inputDateValue: Ref<InputCalendarValue> = ref(getInputDateValue()) as Ref<InputCalendarValue>

const updateInputDateValue = (value: InputCalendarValue) => {
  if (!isEditable.value) return
  inputDateValue.value = value
  const nextNormalized = value ? value.toString() : ''
  const currentNormalized = normalizeToIsoDate(modelValue.value)

  if (nextNormalized === currentNormalized) {
    return
  }

  setInputDateValue(value)
}

watch(() => modelValue.value, () => {
  const nextValue = getInputDateValue()
  const nextNormalized = nextValue ? nextValue.toString() : ''
  const currentValue = inputDateValue.value
  const currentNormalized = currentValue ? currentValue.toString() : ''

  if (nextNormalized === currentNormalized) {
    return
  }

  inputDateValue.value = nextValue
})
</script>

<template>
  <UPopover :open="isOpen" @update:open="updateOpen">
    <LocalizedDateInput
      data-field-container="Composite editor; its individual field declarations own their identities."
      :model-value="inputDateValue as DateFieldRootProps['modelValue']"
      :disabled="isInteractionDisabled"
      :readonly="readonly"
      :min-value="minValue"
      :max-value="maxValue"
      class="w-full"
      @update:model-value="updateInputDateValue" />

    <template #content>
      <UCalendar
        data-field-container="Composite editor; its individual field declarations own their identities."
        :range="false"
        :multiple="false"
        :calendar-label="t('common.calendar_date')"
        :model-value="inputDateValue as CalendarProps['modelValue']"
        :disabled="isInteractionDisabled"
        :readonly="readonly"
        :min-value="minValue"
        :max-value="maxValue"
        class="p-2"
        @update:model-value="updateInputDateValue" />
    </template>
  </UPopover>
</template>
