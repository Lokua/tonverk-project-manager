import styled from '@emotion/styled'
import { useLayoutEffect, useRef } from 'react'

import { type AudioKind, slotNumber } from '../../project/pools'
import { displayCardPath } from '../../project/usage'
import type { poolRows } from '../poolRows'

type Props = {
  label: string
  kind: AudioKind
  internal: boolean
  ids: number[]
  rows: ReturnType<typeof poolRows>
  samples: Record<number, string>
  selected?: number
  highlighted?: number
  // The move destination the arrow keys are on.
  keyTarget?: number
  getTag: (id: number) => string | undefined
  onPickRow: (id: number) => void
  onPointRow?: (id: number, x: number, y: number) => void
  onDoubleClickRow?: () => void
  onLeaveRows?: () => void
}

const Scroll = styled.div`
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  scroll-padding-top: 26px;
  background: var(--bg-canvas);
  border-top: 1px solid var(--border-canvas);

  table {
    width: 100%;
    font-size: 11px;
    text-align: left;
    border-spacing: 0;
  }

  th,
  td {
    padding: 5px 8px;
    white-space: nowrap;
    border-bottom: 1px solid var(--border-color);

    &:first-child {
      min-width: 64px;
    }

    /* Keep earlier columns at their content width and fill the row on the right. */
    &:last-child {
      width: 100%;
    }
  }

  td[data-usage]::before {
    display: inline-block;
    width: 7px;
    height: 7px;
    margin-right: 6px;
    vertical-align: 1px;
    content: '';
    background: var(--usage-unused);
    border-radius: 50%;
  }

  td[data-usage='used']::before {
    background: var(--usage-used);
  }

  td[data-usage='indirect']::before {
    background: var(--usage-indirect);
  }

  td[data-usage='missing']::before {
    background: var(--usage-missing);
  }

  thead th {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--bg-controls);
  }

  tbody th {
    font-weight: normal;
    color: var(--accent);
  }

  td:last-child,
  tr[data-empty='true'] {
    color: color-mix(in srgb, var(--text-color) 70%, var(--bg-canvas));
  }

  tr[data-empty='true'] th {
    color: inherit;
  }

  /* The selected row shows where the keyboard is. */
  &:focus-visible {
    outline: none;
  }

  td small {
    margin-left: 6px;
    font-size: 10px;
    color: var(--accent);
  }

  tbody tr {
    cursor: default;
    user-select: none;
    -webkit-user-select: none;

    &:hover {
      background: var(--accent-modified-hover);
    }

    &[aria-selected='true'] {
      background: var(--accent-selected);
    }
  }
`

export default function PoolTable({
  label,
  kind,
  internal,
  ids,
  rows,
  samples,
  selected,
  highlighted,
  keyTarget,
  getTag,
  onPickRow,
  onPointRow,
  onDoubleClickRow,
  onLeaveRows,
}: Props) {
  const activeRow = useRef<HTMLTableRowElement>(null)
  const targetRow = useRef<HTMLTableRowElement>(null)

  // A new bank or filter remounts the table, which reveals the row again.
  useLayoutEffect(
    function revealSelectedRow() {
      activeRow.current?.scrollIntoView({
        block: 'nearest',
      })
    },
    [selected],
  )

  // A row under the pointer is already in view.
  useLayoutEffect(
    function revealKeyTarget() {
      if (keyTarget !== undefined) {
        targetRow.current?.scrollIntoView({
          block: 'nearest',
        })
      }
    },
    [keyTarget],
  )

  return (
    <Scroll
      role="region"
      aria-label={label}
      tabIndex={0}
      onMouseLeave={onLeaveRows}
    >
      <table aria-label={label}>
        <thead>
          <tr>
            <th scope="col">{internal ? 'ID' : 'Slot'}</th>
            <th scope="col">{kind === 'wavetable' ? 'Wavetable' : 'Sample'}</th>
            <th scope="col" title="Pattern usage in this project">
              Usage
            </th>
            <th scope="col">Folder</th>
          </tr>
        </thead>
        <tbody>
          {ids.map((id) => {
            const file = samples[id] && displayCardPath(samples[id])
            const split = file?.lastIndexOf('/') ?? -1
            const tag = getTag(id)

            return (
              <tr
                key={id}
                data-empty={!file}
                ref={
                  keyTarget === id
                    ? targetRow
                    : selected === id
                      ? activeRow
                      : undefined
                }
                aria-selected={highlighted === id}
                title={file}
                onClick={() => {
                  onPickRow(id)
                }}
                onMouseMove={
                  onPointRow
                    ? (event) => {
                        onPointRow(id, event.screenX, event.screenY)
                      }
                    : undefined
                }
                onDoubleClick={onDoubleClickRow}
              >
                <th scope="row">{internal ? id : slotNumber(id)}</th>
                <td>
                  {file ? file.slice(split + 1) : id === 0 ? 'Off' : 'Empty'}
                  {tag && <small>{tag}</small>}
                </td>
                <td data-usage={rows.indicator[id]}>{rows.status[id]}</td>
                <td>{file?.slice(0, split)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </Scroll>
  )
}
