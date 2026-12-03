import { computed, isRef, ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { TranslatedTabItem } from '~~/shared/types/ui'
import { getSectionTabValue, localizeSectionValue, sectionValueAliases } from '~/utils/section-url-values'

type TranslatedTabInput = Omit<TranslatedTabItem, 'value'> & { value?: string }

type UrlTabStateOptions = {
  tabs: Ref<TranslatedTabInput[]> | TranslatedTabInput[]
  defaultTab?: Ref<string> | string
  defaultKey?: Ref<string> | string
  enabled?: Ref<boolean> | boolean
  queryKey?: string
  historyMode?: 'replace' | 'push'
}

const UNSAFE_MESSAGE_PATH_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype'])

const resolveQueryParamValue = (value: unknown): string => {
  if (Array.isArray(value)) {
    const first = value[0]
    return typeof first === 'string' ? first : ''
  }

  return typeof value === 'string' ? value : ''
}

const toTabValue = (value: string): string => {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

const getMessageForKey = (messages: Record<string, unknown>, key: string): string => {
  const segments = key.split('.')
  let current: unknown = messages

  for (const segment of segments) {
    if (UNSAFE_MESSAGE_PATH_SEGMENTS.has(segment)) {
      return key
    }

    if (typeof current !== 'object' || current == null || !Object.hasOwn(current, segment)) {
      return key
    }

    current = (current as Record<string, unknown>)[segment]
  }

  return typeof current === 'string' && current.length > 0 ? current : key
}

export const resolveUrlTabKey = ({
  queryValue,
  explicitDefaultKey,
  tabKeyToValue,
  tabAliasToKey,
  fallbackKey
}: {
  queryValue: unknown
  explicitDefaultKey: string
  tabKeyToValue: Record<string, string>
  tabAliasToKey: Record<string, string>
  fallbackKey: string
}): string => {
  const keyFromQuery = tabAliasToKey[resolveQueryParamValue(queryValue)]
  if (keyFromQuery) {
    return keyFromQuery
  }

  return explicitDefaultKey && tabKeyToValue[explicitDefaultKey]
    ? explicitDefaultKey
    : fallbackKey
}

export const useUrlTabState = ({
  tabs,
  defaultTab,
  defaultKey,
  enabled = true,
  queryKey = 'section',
  historyMode = 'replace'
}: UrlTabStateOptions) => {
  const { locale, getLocaleMessage } = useI18n()
  const route = useRoute()
  const getRouteBaseName = useRouteBaseName()
  const routeIdentity = computed(() => {
    const name = getRouteBaseName(route)
    return name ? JSON.stringify([name, route.params]) : null
  })
  const router = useRouter()
  const selectedTab: Ref<string> = ref('')
  const selectedTabKey: Ref<string> = ref('')
  const inputTabsRef: Ref<TranslatedTabInput[]> = isRef(tabs) ? tabs : computed(() => tabs)
  const defaultTabRef: Ref<string> = isRef(defaultTab) ? defaultTab : computed(() => defaultTab ?? '')
  const defaultKeyRef: Ref<string> = isRef(defaultKey) ? defaultKey : computed(() => defaultKey ?? '')
  const enabledRef: Ref<boolean> = isRef(enabled) ? enabled : computed(() => enabled)
  const tabsRef = computed<TranslatedTabItem[]>(() =>
    inputTabsRef.value.map(item => ({
      ...item,
      value: getSectionTabValue(item)
    }))
  )
  const tabKeyToValue = computed<Record<string, string>>(() =>
    Object.fromEntries(tabsRef.value.map(item => [item.key, String(item.value)]))
  )
  const tabAliasToKey = computed<Record<string, string>>(() => {
    const aliases = new Map<string, string>()

    for (const item of tabsRef.value) {
      for (const alias of sectionValueAliases(item.value)) aliases.set(alias, item.key)
      aliases.set(item.key, item.key)

      if (typeof getLocaleMessage !== 'function') {
        continue
      }

      const englishLabel = getMessageForKey(getLocaleMessage('en') as Record<string, unknown>, item.key)
      const frenchLabel = getMessageForKey(getLocaleMessage('fr') as Record<string, unknown>, item.key)

      aliases.set(toTabValue(englishLabel), item.key)
      aliases.set(toTabValue(frenchLabel), item.key)
    }

    return Object.fromEntries(aliases)
  })
  const tabValueToKey = computed<Record<string, string>>(() =>
    Object.fromEntries(tabsRef.value.map(item => [String(item.value), item.key]))
  )

  const tabValues = computed(() => tabsRef.value.map(item => String(item.value)))
  const resolvedDefaultTab = computed(() => {
    const explicitDefaultTab = String(defaultTabRef.value || '')
    if (tabValues.value.includes(explicitDefaultTab)) {
      return explicitDefaultTab
    }

    const explicitDefaultKey = String(defaultKeyRef.value || '')
    const tabValueForKey = tabKeyToValue.value[explicitDefaultKey]
    if (tabValueForKey) {
      return tabValueForKey
    }

    const firstTab = tabValues.value[0]
    return firstTab ? String(firstTab) : ''
  })
  const routeLocaleMatches = computed(() => {
    const [localeSegment] = route.path.split('/').filter(Boolean)
    if (localeSegment !== 'en' && localeSegment !== 'fr') {
      return true
    }

    return localeSegment === locale.value
  })

  const normalizeTabValue = (value: string): string => {
    if (tabValues.value.includes(value)) {
      return value
    }

    return resolvedDefaultTab.value
  }

  const resolveTabKey = (queryValue: unknown): string => {
    return resolveUrlTabKey({
      queryValue,
      explicitDefaultKey: String(defaultKeyRef.value || ''),
      tabKeyToValue: tabKeyToValue.value,
      tabAliasToKey: tabAliasToKey.value,
      fallbackKey: tabsRef.value[0]?.key ?? ''
    })
  }

  let deferredSelection: { path: string, query: string, value: string } | null = null
  let pendingNavigation: { signature: string } | null = null

  const updateRouteTab = async (nextTab: string) => {
    if (!enabledRef.value) {
      return
    }

    if (!routeLocaleMatches.value) {
      return
    }

    const nextUrlValue = localizeSectionValue(nextTab, locale.value)
    const currentTab = resolveQueryParamValue(route.query[queryKey])
    if (currentTab === nextUrlValue && !pendingNavigation) {
      return
    }

    const nextQuery = {
      ...route.query,
      [queryKey]: nextUrlValue
    }

    const target = { path: route.path, query: nextQuery, hash: route.hash }
    const signature = JSON.stringify(target)
    if (pendingNavigation?.signature === signature) return

    const navigation = { signature }
    pendingNavigation = navigation
    try {
      if (historyMode === 'push') {
        await router.push(target)
      } else {
        await router.replace(target)
      }
    } finally {
      if (pendingNavigation === navigation) pendingNavigation = null
    }
  }

  watch(
    [() => route.path, () => route.query[queryKey], tabValues, resolvedDefaultTab, enabledRef, locale, routeIdentity],
    ([routePath, queryTab, , defaultValue, isEnabled], previousValues) => {
      if (deferredSelection && (
        deferredSelection.path !== routePath
        || deferredSelection.query !== resolveQueryParamValue(queryTab)
        || !tabValues.value.includes(deferredSelection.value)
      )) {
        deferredSelection = null
      }
      if (!isEnabled) {
        return
      }

      const preservePendingSelection = previousValues !== undefined
        && (pendingNavigation !== null || !routeLocaleMatches.value || locale.value !== previousValues[5] || routePath !== previousValues[0])
        && (routePath === previousValues[0] || (routeIdentity.value !== null && routeIdentity.value === previousValues[6]))
        && resolveQueryParamValue(queryTab) === resolveQueryParamValue(previousValues[1])
        && defaultValue === previousValues[3]
        && isEnabled === previousValues[4]
        && tabValues.value.includes(selectedTab.value)
      const nextTabKey = deferredSelection
        ? tabValueToKey.value[deferredSelection.value] ?? resolveTabKey(queryTab)
        : preservePendingSelection
          ? tabValueToKey.value[selectedTab.value] ?? resolveTabKey(queryTab)
          : resolveTabKey(queryTab)
      deferredSelection = null
      const nextTabValue = normalizeTabValue(tabKeyToValue.value[nextTabKey] ?? '')

      if (selectedTabKey.value !== nextTabKey) {
        selectedTabKey.value = nextTabKey
      }

      if (selectedTab.value !== nextTabValue) {
        selectedTab.value = nextTabValue
      }

      if (nextTabValue) {
        updateRouteTab(nextTabValue).catch((error: unknown) => {
          if (import.meta.dev) {
            console.error('[useUrlTabState] failed to sync section query', error)
          }
        })
      }
    },
    { immediate: true }
  )

  watch(selectedTab, value => {
    if (!enabledRef.value) {
      deferredSelection = tabValues.value.includes(value)
        ? { path: route.path, query: resolveQueryParamValue(route.query[queryKey]), value }
        : null
      return
    }

    const normalizedTab = normalizeTabValue(String(value || ''))
    if (selectedTab.value !== normalizedTab) {
      selectedTab.value = normalizedTab
      return
    }

    const nextTabKey = tabValueToKey.value[normalizedTab] ?? resolveTabKey(normalizedTab)
    if (selectedTabKey.value !== nextTabKey) {
      selectedTabKey.value = nextTabKey
    }

    if (normalizedTab) {
      updateRouteTab(normalizedTab).catch((error: unknown) => {
        if (import.meta.dev) {
          console.error('[useUrlTabState] failed to sync section query', error)
        }
      })
    }
  }, { flush: 'sync' })

  return {
    tabs: tabsRef,
    selectedTab,
    selectedTabKey,
    defaultTab: resolvedDefaultTab
  }
}
