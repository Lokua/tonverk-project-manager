import Button, { PrimaryButton } from '../shared/Button'
import Dialog from '../shared/Dialog'

type Props = {
  project: string
  destination: string
  changeCount: number
  onDiscard: () => void
  onKeep: () => void
  onSave: () => void
}

export default function UnsavedDialog({
  project,
  destination,
  changeCount,
  onDiscard,
  onKeep,
  onSave,
}: Props) {
  return (
    <Dialog
      narrow
      title={`Save changes to ${project} first?`}
      onClose={onKeep}
      actions={
        <>
          <Button type="button" onClick={onDiscard}>
            Discard changes
          </Button>
          <Button type="button" onClick={onKeep}>
            Keep editing
          </Button>
          <PrimaryButton type="button" onClick={onSave}>
            Save
          </PrimaryButton>
        </>
      }
    >
      <p>
        {changeCount === 1 ? '1 change isn’t' : `${changeCount} changes aren’t`}{' '}
        saved yet. You’re about to {destination}.
      </p>
    </Dialog>
  )
}
