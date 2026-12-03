<script setup lang="ts">
import { defineComponent, h } from 'vue'
import type { NavigationMenuItem, NavigationMenuSlots } from '@nuxt/ui'
import UNavigationMenu from '@nuxt/ui/components/NavigationMenu.vue'

const { label } = defineProps<{ label: string }>()
defineSlots<NavigationMenuSlots<NavigationMenuItem[]>>()
const NavigationRoot = defineComponent({
  inheritAttrs: false,
  setup: (_, { attrs, slots }) => () => h('nav', { ...attrs, 'aria-label': label }, slots.default?.())
})
</script>

<template>
  <UNavigationMenu :as="NavigationRoot" v-bind="$attrs">
    <template v-for="(_, name) in $slots" #[name]="slotData">
      <slot :name="name" v-bind="slotData || {}" />
    </template>
  </UNavigationMenu>
</template>
