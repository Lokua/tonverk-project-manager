import Dialog from '../shared/Dialog'
import { PrimaryButton } from '../shared/Button'

type Props = {
  project: string
  backup: string
  onClose: () => void
}

export default function SavedDialog({ project, backup, onClose }: Props) {
  return (
    <Dialog
      narrow
      title={`${project} is saved`}
      onClose={onClose}
      actions={
        <PrimaryButton type="button" onClick={onClose}>
          Close
        </PrimaryButton>
      }
    >
      <p>
        Reload it on Tonverk to hear the changes. The previous version is kept
        at {backup}.
      </p>
    </Dialog>
  )
}
