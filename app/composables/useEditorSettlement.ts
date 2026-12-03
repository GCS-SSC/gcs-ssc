import type { ActionContext } from '~/composables/useActionContext'
import type { CaptureCommittedSettlement } from '~/composables/useCommittedSettlement'

type EditorOpening = {
  captureSession: () => number | null
  isCurrentSession: (session: number) => boolean
  isLatestSession: (session: number) => boolean
  closeSession: (session: number) => boolean
}

export const useEditorSettlement = (opening: EditorOpening) => (
  context: ActionContext,
  captureCommitted: CaptureCommittedSettlement
) => {
  const session = opening.captureSession()
  const action = context.capture()
  const committed = captureCommitted()
  if (session === null || !action?.canDispatch() || !committed?.canDispatch()) return null

  const isCurrent = () => action.isCurrent() && opening.isCurrentSession(session)
  return {
    session,
    action,
    isCurrent,
    canDispatch: () => opening.isCurrentSession(session) && action.canDispatch() && committed.canDispatch(),
    acknowledge: async () => {
      const closed = isCurrent() && opening.closeSession(session)
      const result = await committed.settle()
      return closed && result.kind === 'refreshed' && action.isCurrent() && opening.isLatestSession(session)
    }
  }
}
