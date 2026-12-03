import type { GuideDocument } from '@gcs-ssc/guided-help/contracts'

export const useGuidedHelpDiscovery = () => ({
  items: useState<{ id: string, agencyId?: string, agencyName?: { en: string, fr: string }, document: GuideDocument }[]>('guided-help.discovery.items', () => []),
  loading: useState<boolean>('guided-help.discovery.loading', () => false),
  active: useState<boolean>('guided-help.discovery.active', () => false),
  requestedGuideId: useState<string | null>('guided-help.discovery.request', () => null)
})
