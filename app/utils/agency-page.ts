import type { Ref } from 'vue'
import type { ActionContext } from '~/composables/useActionContext'
import type { CrudModalSession, useCrudModalPending } from '~/composables/useCrudModal'
import { throwFetchResponseError } from '~/utils/fetch-error'
import type { AgencyProfileItem } from '~~/shared/types/schemas'

export interface AgencySaveOptions {
  selectedAgency: Ref<Partial<AgencyProfileItem> | null>
  captureSession: () => CrudModalSession | null
  closeSession: (session: CrudModalSession | null) => boolean
  isActive: () => boolean
  context: ActionContext
  pending: Pick<ReturnType<typeof useCrudModalPending>, 'begin' | 'end'>
  buildRequestUrl: (path: string) => RequestInfo | URL
  refresh: () => Promise<void>
  refreshStatusCatalogAgency?: (agencyId: string) => Promise<void>
  showError: (error: unknown) => void
}

export interface AgencyHeroStatsSource {
  stats?: {
    total?: number | string | null
    active?: number | string | null
  } | null
}

export const buildAgencySaveRequest = (agency: Partial<AgencyProfileItem>) => ({
  path: agency.id ? `/api/agency/${agency.id}` : '/api/agency',
  method: agency.id ? 'PATCH' as const : 'POST' as const,
  body: agency
})

export const buildAgencyHeroStats = (
  source: AgencyHeroStatsSource | null | undefined,
  translate: (key: string) => string
) => [
  {
    label: translate('agency.total'),
    value: Number(source?.stats?.total ?? 0)
  },
  {
    label: translate('agency.active_count'),
    value: Number(source?.stats?.active ?? 0),
    accent: true,
    visible: source?.stats?.active !== undefined
  }
]

export const saveAgencyProfile = async (options: AgencySaveOptions) => {
  const operation = options.context.capture()
  const session = options.captureSession()
  if (!operation?.canDispatch() || !options.isActive() || !options.selectedAgency.value || session === null || !options.pending.begin(session)) {
    return
  }

  const ownsSession = () => options.isActive() && operation.isCurrent() && options.captureSession() === session
  const request = buildAgencySaveRequest({ ...options.selectedAgency.value })
  try {
    const response = await fetch(options.buildRequestUrl(request.path), {
      method: request.method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request.body)
    })
    if (!response.ok) {
      await throwFetchResponseError(response)
    }

    if (!options.isActive()) return
    if (request.method === 'POST' && options.refreshStatusCatalogAgency) {
      const created = await response.json() as { id?: string | number }
      if (!options.isActive()) return
      if (created.id !== undefined) {
        try {
          await options.refreshStatusCatalogAgency(String(created.id))
        } catch (error: unknown) {
          if (ownsSession()) options.showError(error)
        }
      }
    }

    if (!options.isActive()) return
    if (operation.isCurrent()) options.closeSession(session)
    try {
      await options.refresh()
    } catch (refreshError) {
      if (options.isActive() && options.captureSession() === null) options.showError(refreshError)
    }
  } catch (error: unknown) {
    if (ownsSession()) options.showError(error)
  } finally {
    options.pending.end(session)
  }
}
