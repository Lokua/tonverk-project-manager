import styled from '@emotion/styled'

import { type AudioKind, type Pools, formatSlot } from '../../project/pools'
import type { ReferenceIndex } from '../../project/bridge'
import { fileName } from '../../project/cardFiles'
import { type SlotNote } from '../../project/edits'
import { displayCardPath, fileAssignments } from '../../project/usage'
import Button from '../../shared/Button'
import Pane from '../../shared/Pane'
import SlotUsage from './SlotUsage'

const Body = styled.div`
  flex: 1;
  min-height: 0;
  padding: 0 12px 12px;
  overflow: auto;

  &:focus-visible {
    outline: none;
  }

  > h3 {
    margin: 0 0 2px;
    font-size: 12px;
    color: var(--strong-text);
    overflow-wrap: anywhere;
  }

  > p {
    margin-bottom: 10px;
    overflow-wrap: anywhere;
  }

  > [data-tone='missing'] {
    color: var(--usage-missing);
  }

  > [data-tone='indirect'] b {
    color: var(--usage-indirect);
  }

  details {
    padding: 8px 0;
    border-top: 1px solid var(--border-color);
  }

  summary {
    font-weight: bold;
    cursor: pointer;

    small {
      margin-left: 6px;
      font-weight: normal;
    }
  }

  summary b {
    color: var(--accent);
  }

  section strong {
    color: var(--strong-text);
  }

  details p {
    margin-top: 6px;
    overflow-wrap: anywhere;
  }

  details p span,
  section span {
    color: var(--strong-text);
  }

  section {
    margin-top: 8px;
  }

  section > div {
    display: flex;
    justify-content: space-between;
    gap: 6px;
  }

  section span {
    max-width: 46%;
    text-align: right;
  }

  [role='alert'] {
    color: var(--warning);
  }
`

const Actions = styled.div`
  display: flex;
  flex: none;
  gap: 4px;
`

const Original = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
  padding: 4px 2px 4px 9px;
  background: var(--accent-modified);

  span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
`

type Props = {
  project: string
  references?: ReferenceIndex
  kind: AudioKind
  pools: Pools
  id?: number
  missing: boolean
  notes: SlotNote[]
  busy: boolean
  // Shown as the tooltip of a disabled button. The button is enabled without
  // one.
  clearDisabledReason?: string
  moveDisabledReason?: string
  onChoose?: () => void
  onMove: () => void
  onClear: () => void
  onRevert: (note: SlotNote) => void
}

export default function SlotDetails({
  id,
  pools,
  kind,
  notes,
  busy,
  clearDisabledReason,
  moveDisabledReason,
  onChoose,
  onMove,
  onClear,
  onRevert,
  ...rest
}: Props) {
  const path =
    id === undefined ? undefined : fileAssignments(pools, kind)(id).path

  return (
    <Pane aria-label="Details">
      <header>
        <h2>
          {id === undefined ? (
            'Nothing selected'
          ) : (
            <b>{formatSlot(kind, id)}</b>
          )}
        </h2>
        {onChoose && !path && (
          <Button type="button" disabled={busy} onClick={onChoose}>
            Add {kind}
          </Button>
        )}
        {onChoose && path && (
          <Actions>
            <Button type="button" disabled={busy} onClick={onChoose}>
              Replace
            </Button>
            <Button
              type="button"
              title={
                moveDisabledReason ?? 'Move to another slot, or swap with one'
              }
              disabled={busy || moveDisabledReason !== undefined}
              onClick={onMove}
            >
              Move
            </Button>
            <Button
              type="button"
              title={
                clearDisabledReason ??
                'Empty this slot. The file stays on the card.'
              }
              disabled={busy || clearDisabledReason !== undefined}
              onClick={onClear}
            >
              Clear
            </Button>
          </Actions>
        )}
      </header>
      <Body tabIndex={0}>
        {id === undefined ? (
          <p>Select a row to see where it’s used.</p>
        ) : (
          <>
            {path && (
              <>
                <h3>{fileName(path)}</h3>
                <p>{displayCardPath(path)}</p>
              </>
            )}
            {notes.map((note) => (
              <Original key={note.label}>
                <span>{note.text}</span>
                <Button
                  type="button"
                  aria-label={note.label}
                  disabled={busy}
                  onClick={() => {
                    onRevert(note)
                  }}
                >
                  Revert
                </Button>
              </Original>
            ))}
            <SlotUsage key={id} id={id} pools={pools} kind={kind} {...rest} />
          </>
        )}
      </Body>
    </Pane>
  )
}
