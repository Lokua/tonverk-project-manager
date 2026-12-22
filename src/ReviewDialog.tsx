import styled from '@emotion/styled'

import Button from './Button'
import PrimaryButton from './PrimaryButton'
import Dialog from './Dialog'
import { formatSlot } from './banks'
import { fileName } from './cardFiles'
import type { Change, Edits } from './edits'
import type { PatternChange } from './patterns'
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
  changes: Change[]
  // In the order they were made.
  patternChanges: PatternChange[]
  onRevert: (revert: (edits: Edits) => Edits) => void
  onSave: () => void
  onClose: () => void
}

export default function ReviewDialog({
  project,
  changes,
  patternChanges,
  onRevert,
  onSave,
  onClose,
}: Props) {
  const hasChanges = changes.length > 0 || patternChanges.length > 0

  return (
    <Dialog
      title={`Unsaved changes to ${project}`}
      onClose={onClose}
      actions={
        <>
          <Button type="button" onClick={onClose}>
            Close
          </Button>
          <PrimaryButton type="button" disabled={!hasChanges} onClick={onSave}>
            Save
          </PrimaryButton>
        </>
      }
    >
      {!hasChanges && <p>Nothing left to save.</p>}
      <Changes>
        {changes.map((change) => (
          <li key={change.key}>
            <b>{formatSlot(change.kind, change.slot)}</b>
            <div>
              <p>{describe(change)}</p>
              <p>{change.impact}</p>
            </div>
            <Button
              type="button"
              aria-label={`Revert ${formatSlot(change.kind, change.slot)}`}
              onClick={() => {
                onRevert(change.revert)
              }}
            >
              Revert
            </Button>
          </li>
        ))}
        {patternChanges.map(({ key, slot, text, impact, revert }) => (
          <li key={key}>
            <b>{slot}</b>
            <div>
              <p>
                <strong>{text}</strong>
              </p>
              <p>{impact}</p>
            </div>
            <Button
              type="button"
              aria-label={`Revert ${slot}`}
              title={
                revert ? undefined : 'Revert the later changes to it first'
              }
              disabled={!revert}
              onClick={() => {
                if (revert) {
                  onRevert(revert)
                }
              }}
            >
              Revert
            </Button>
          </li>
        ))}
      </Changes>
    </Dialog>
  )
}

function describe({ kind, type, from = 0, before = '', after = '' }: Change) {
  switch (type) {
    case 'swap':
      return (
        <>
          Swapped with {formatSlot(kind, from)}.{' '}
          <strong>
            {fileName(after)} ⇄ {fileName(before)}
          </strong>
        </>
      )
    case 'move':
      return (
        <>
          Moved from {formatSlot(kind, from)}.{' '}
          <strong>{fileName(after)}</strong>
        </>
      )
    case 'clear':
      return (
        <>
          Cleared. <strong>{displayCardPath(before)}</strong>
        </>
      )
    case 'add':
      return (
        <>
          Added to an empty slot. <strong>{displayCardPath(after)}</strong>
        </>
      )
    case 'replace':
      return (
        <>
          {displayCardPath(before)} → <strong>{displayCardPath(after)}</strong>
        </>
      )
  }
}
