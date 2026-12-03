import { LazyCommonConfirmDialog } from '#components'
import type { ConfirmDialogOptions } from '~~/shared/types/ui'

export const useConfirmDialog = () => {
  const overlay = useOverlay()

  return (options: ConfirmDialogOptions): Promise<boolean> => {
    const modal = overlay.create(LazyCommonConfirmDialog, {
      destroyOnClose: true,
      props: options
    })

    return modal.open()
  }
}
