<script setup lang="ts">
import { computed, useId } from 'vue'
import type { TranslatedTabItem } from '~~/shared/types/ui'

const { items, contentTestId, priorityValues = [], sectionDescription, helpNavigationTarget, helpNavigationValue, helpNavigationGroupTarget } = defineProps<{
  items: TranslatedTabItem[]
  contentTestId?: string
  priorityValues?: string[]
  helpNavigationGroupTarget?: string
  helpNavigationTarget?: string
  helpNavigationValue?: string
  sectionDescription?: string
}>()
const selectedTab = defineModel<string>({ required: true })
const { t } = useI18n()
const panelId = `detail-workspace-panel-${useId()}`
const selectedItem = computed(() => items.find(item => item.value === selectedTab.value))
const title = computed(() => selectedItem.value?.label ?? (selectedItem.value ? t(selectedItem.value.key) : ''))
</script>

<template>
  <CommonEntityEditorWorkspace :content-test-id="contentTestId">
    <template #sidebar>
      <div :data-help-target="helpNavigationGroupTarget" data-help-kind="section">
        <CommonTranslatedTabs v-model="selectedTab" ordering="localized" data-field-container="Page navigation state, not a business input field." :items="items" :help-navigation-target="helpNavigationTarget" :help-navigation-value="helpNavigationValue" :priority-values="priorityValues" :external-panel-id="panelId" orientation="vertical" :ui="{ root: 'w-full', list: 'w-full flex-col items-stretch p-0', trigger: 'w-full justify-start' }">
          <template v-if="$slots['navigation-leading']" #list-leading>
            <slot name="navigation-leading" />
          </template>
        </CommonTranslatedTabs>
      </div>
    </template>
    <CommonDetailSection :id="panelId" role="tabpanel" :aria-label="title" :title="title" :description="sectionDescription">
      <template v-if="$slots['title-trailing']" #title-trailing>
        <slot name="title-trailing" />
      </template>
      <template v-if="$slots.actions" #actions>
        <slot name="actions" />
      </template>
      <template v-if="$slots.notices" #notices>
        <slot name="notices" />
      </template>
      <slot />
    </CommonDetailSection>
  </CommonEntityEditorWorkspace>
</template>
