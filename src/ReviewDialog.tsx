import styled from '@emotion/styled'

import Button from './Button'
import PrimaryButton from './PrimaryButton'
import Dialog from './Dialog'
import { type Pool, slotLabel } from './banks'
import type { Replacement } from './bridge'
import { describeImpact } from './edits'
import { displayCardPath } from './usage'

const Changes = styled.ul`
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;

  > li {
    display: grid;
    grid-template-columns: 34px minmax(0, 1fr) auto;
    align-items: start;
    gap: 6px;
    padding: 9px 0;
    border-top: 1px solid var(--border-color);
  }

  > li > b {
    line-height: 1.5;
    color: var(--accent);
  }

  p:last-child {
    color: var(--quiet-text);
  }
`

type Props = {
  project: string
  pool: Pool
  changes: Replacement[]
  onRevert: (change: Replacement) => void
  onSave: () => void
  onClose: () => void
}

export default function ReviewDialog({
  project,
  pool,
  changes,
  onRevert,
  onSave,
  onClose,
}: Props) {
  const ordered = [...changes].sort((a, b) => a.id - b.id)

  return (
    <Dialog
      title={`Unsaved changes to ${project}`}
      onClose={onClose}
      actions={
        <>
          <Button type="button" onClick={onClose}>
            Close
          </Button>
          <PrimaryButton
            type="button"
            disabled={!changes.length}
            onClick={onSave}
          >
            Save
          </PrimaryButton>
        </>
      }
    >
      {!changes.length && <p>Nothing left to save.</p>}
      <Changes>
        {ordered.map((change) => (
          <li key={change.id}>
            <b>{slotLabel(change.id)}</b>
            <div>
              <p>
                {displayCardPath(change.before)} →{' '}
                <strong>{displayCardPath(change.after)}</strong>
              </p>
              <p>{describeImpact(pool, change.id)}</p>
            </div>
            <Button
              type="button"
              aria-label={`Revert ${slotLabel(change.id)}`}
              onClick={() => onRevert(change)}
            >
              Revert
            </Button>
          </li>
        ))}
      </Changes>
    </Dialog>
  )
}
