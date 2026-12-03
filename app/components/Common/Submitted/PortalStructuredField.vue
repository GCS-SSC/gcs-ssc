<script setup lang="ts">
import { computed, useId } from 'vue'
import {
  decodeSubmittedAnswer,
  normalizeSubmittedPart,
  submittedPartChoices,
  submittedStructuredParts,
  submissionRecord
} from '~/utils/submitted-application'
import type { SubmittedStructuredKind } from '~/utils/submitted-application'

const { kind, label, hint, required, value } = defineProps<{
  kind: SubmittedStructuredKind
  label: string
  hint: string
  required: boolean
  value: string
}>()
const emit = defineEmits<{ change: [value: string] }>()
const { t, locale } = useI18n()
const hintId = useId()
const noSelection = 'none'
const answer = computed(() => submissionRecord(decodeSubmittedAnswer(value)))
const populated = computed(() => Object.values(answer.value).some(part => typeof part === 'string' && part.trim()))
const controls = computed(() => submittedStructuredParts[kind].map(part => {
  const raw = String(answer.value[part.key] ?? '')
  const current = normalizeSubmittedPart(part.key, raw, answer.value)
  const choices = submittedPartChoices(part.key, answer.value, locale.value, t)
  if (choices.length && current && !choices.some(option => option.value === current)) {
    choices.unshift({ value: current, label: raw })
  }
  if (choices.length) {
    choices.unshift({ value: noSelection, label: t('submitted_application.none') })
  }
  return { ...part, current, choices }
}))
const update = (key: string, next: string | undefined) => {
  const { [key]: _previous, ...retained } = answer.value
  const changed = next && next !== noSelection ? { ...answer.value, [key]: next } : retained
  emit('change', Object.keys(changed).length ? JSON.stringify(changed) : '')
}
</script>

<template>
  <fieldset class="min-w-0 space-y-3" :aria-describedby="hint ? hintId : undefined">
    <legend class="mb-2 font-medium">
      {{ label }}
    </legend>
    <p v-if="hint" :id="hintId" class="text-sm text-muted">
      {{ hint }}
    </p>
    <div class="grid gap-3 sm:grid-cols-2">
      <UFormField
        v-for="part in controls" :key="part.key"
        data-field-exclude="Question and label are supplied by the pinned Portal form."
        :label="t(part.label)" :required="part.required && (required || populated)">
        <USelect
          v-if="part.choices.length" class="w-full"
          :model-value="part.current || noSelection" :items="part.choices"
          @update:model-value="update(part.key, $event)" />
        <UInput
          v-else class="w-full" :model-value="part.current" :maxlength="255"
          :type="part.key === 'email' ? 'email' : part.key === 'mainPhone' || part.key === 'businessPhone' ? 'tel' : 'text'"
          @update:model-value="update(part.key, $event)" />
      </UFormField>
    </div>
  </fieldset>
</template>
