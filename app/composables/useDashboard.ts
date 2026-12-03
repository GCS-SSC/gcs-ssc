import { createSharedComposable, useLocalStorage, useBreakpoints, breakpointsTailwind } from '@vueuse/core'
import { computed } from 'vue'

const _useDashboard = () => {
  const heroCollapsedStates = useLocalStorage<Record<string, boolean>>('dashboard-hero-collapsed-states', {})

  const breakpoints = useBreakpoints(breakpointsTailwind)
  const isMobile = breakpoints.smaller('sm')

  const getHeroCollapsed = (key: string) =>
    computed<boolean>({
      get: () => heroCollapsedStates.value[key] ?? isMobile.value,
      set: value => {
        heroCollapsedStates.value[key] = value
      }
    })

  return {
    getHeroCollapsed
  }
}

export const useDashboard = createSharedComposable(_useDashboard)
