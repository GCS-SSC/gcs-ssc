import { h } from 'vue'
import type { VNode } from 'vue'
import type { z } from 'zod'
import { localizeBilingualIssueParams, translateZodIssueMessage } from '~~/shared/utils/zod-i18n'

export type LocalizedToastText = string | (() => VNode)

export const useLocalizedToast = () => {
  const toast = useToast()
  const { t, locale } = useI18n({ useScope: 'global' })

  const localized = (key: string, params: Record<string, unknown> = {}) => {
    const snapshot = { ...params }
    return () => h('span', t(key, snapshot))
  }

  const validation = (issue: z.ZodIssue) => () => h('span', translateZodIssueMessage(
    issue.message,
    issue,
    (key, params) => t(key, localizeBilingualIssueParams(params ?? {}, locale.value === 'fr' ? 'fr' : 'en'))
  ))

  type Notification = Parameters<typeof toast.add>[0] & { title: LocalizedToastText; description: LocalizedToastText }
  const add = (notification: Notification) => toast.add(notification)

  return { ...toast, add, localized, validation }
}
