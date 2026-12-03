import type { useLocalizedToast } from '~/composables/useLocalizedToast'
import type { TransferPaymentProfileForm } from '~~/shared/types/transfer-payment-ui'

export interface TransferPaymentProfileSaveRequest {
  url: string
  method: 'PATCH' | 'POST'
  body: Record<string, unknown>
  isUpdate: boolean
}

interface CompleteTransferPaymentProfileSaveOptions {
  isUpdate: boolean
  close: () => void
  refresh: () => Promise<void> | void
  t: (key: string) => string
  toast: Pick<ReturnType<typeof useLocalizedToast>, 'add' | 'localized'>
}

export interface TransferPaymentHeroStatsSource {
  stats?: {
    total?: number | string | null
    active?: number | string | null
  } | null
}

export const buildTransferPaymentProfileSaveRequest = (
  payload: TransferPaymentProfileForm,
  agencyId?: string
): TransferPaymentProfileSaveRequest => {
  const isUpdate = Boolean(payload.id)
  return {
    url: isUpdate ? `/api/transfer-payments/${payload.id}` : '/api/transfer-payments',
    method: isUpdate ? 'PATCH' : 'POST',
    body: {
      ...payload,
      ...(agencyId ? { egcs_tp_agency: agencyId } : {})
    },
    isUpdate
  }
}

export const completeTransferPaymentProfileSave = async (
  options: CompleteTransferPaymentProfileSaveOptions
): Promise<void> => {
  options.close()
  options.toast.add({
    title: options.toast.localized('common.success'),
    description: options.toast.localized(options.isUpdate ? 'common.updated_success' : 'common.added_success'),
    color: 'success'
  })
  await options.refresh()
}

export const buildTransferPaymentHeroStats = (
  source: TransferPaymentHeroStatsSource | null | undefined,
  translate: (key: string) => string
) => [
  {
    label: translate('transfer_payment.title'),
    value: Number(source?.stats?.total ?? 0)
  },
  {
    label: translate('transfer_payment.active_count'),
    value: Number(source?.stats?.active ?? 0),
    accent: true,
    visible: source?.stats?.active !== undefined
  }
]
