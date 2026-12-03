import { nextTick, watch } from 'vue'
import type { WatchSource } from 'vue'
import type { CommittedReadbackResult } from '~/composables/useCommittedSettlement'

type NativeSubmissionOverview = {
  isLinked: () => boolean
  refreshLinked: () => Promise<boolean>
  refresh: () => Promise<unknown>
  status: () => string
  error: () => unknown
}

type NativeSubmissionReads = {
  actorId: WatchSource<string | undefined>
  permissionRevision: WatchSource<string>
  overview: NativeSubmissionOverview
  reads: { clear: () => void, refresh?: () => Promise<void> }[]
}

export const useNativeSubmissionReads = ({ actorId, permissionRevision, overview, reads }: NativeSubmissionReads) => {
  watch([actorId, permissionRevision], async ([id], _previous, onCleanup) => {
    let current = true
    onCleanup(() => {
      current = false
    })
    for (const read of reads) read.clear()
    if (!id) return

    await nextTick()
    if (!current) return
    for (const read of reads) void read.refresh?.()
  }, { flush: 'sync' })

  const readback = async (): Promise<CommittedReadbackResult> => {
    let linkedLoaded = true
    if (overview.isLinked()) linkedLoaded = await overview.refreshLinked()
    else await overview.refresh()
    return linkedLoaded && overview.status() === 'success'
      ? { kind: 'available' }
      : { kind: 'unavailable', error: overview.error() }
  }

  return { readback }
}
