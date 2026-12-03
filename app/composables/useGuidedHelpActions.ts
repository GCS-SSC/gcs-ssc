import type { GuideActionChannel } from '@gcs-ssc/guided-help/runtime'

export const useGuidedHelpActions = (): GuideActionChannel => useNuxtApp().$guidedHelpActions
