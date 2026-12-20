import styled from '@emotion/styled'
import { useState } from 'react'

import { type Pool, getBanks } from './banks'

type Props = {
  pool: Pool
}

const Panel = styled.section`
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  gap: 10px;

  nav {
    display: flex;
    gap: 4px;
  }

  button {
    padding: 6px 10px;
    font-size: 11px;
    white-space: nowrap;

    &[aria-pressed='true'] {
      color: var(--strong-text);
      background: var(--accent-selected);
      border-color: var(--accent-border);
    }
  }

  nav[aria-label='Banks'] button {
    display: grid;
    flex: 1;
    gap: 3px;
    padding: 5px 0;
    font-size: 13px;

    span {
      font-size: 10px;
    }

    &[aria-pressed='true'] b {
      color: var(--accent);
    }
  }
`

const Scroll = styled.div`
  flex: 1;
  overflow: auto;
  background: var(--bg-canvas);
  border: 1px solid var(--border-canvas);

  table {
    width: 100%;
    font-size: 11px;
    text-align: left;
    border-spacing: 0;
    table-layout: fixed;
  }

  th,
  td {
    padding: 5px 8px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    border-bottom: 1px solid var(--border-color);

    &:first-child {
      width: 64px;
    }

    &:nth-child(2) {
      width: 42%;
    }
  }

  thead th {
    position: sticky;
    top: 0;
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

  tbody tr:hover {
    background: var(--accent-modified-hover);
  }
`

export default function SamplePool({ pool }: Props) {
  const [internal, setInternal] = useState(false)
  const [index, setIndex] = useState(0)
  const banks = getBanks(pool.slots)
  const bank = banks[index]
  const samples = internal ? pool.internal : pool.slots
  const internalIds = Object.keys(pool.internal).map(Number)
  const ids = internal ? internalIds : bank.ids
  const label = internal ? 'Internal samples' : `Bank ${bank.name}`

  function onClickPool() {
    setInternal(false)
  }

  function onClickInternal() {
    setInternal(true)
  }

  return (
    <Panel>
      <nav aria-label="Sample views">
        <button aria-pressed={!internal} onClick={onClickPool}>
          Sample pool ({Object.keys(pool.slots).length})
        </button>
        <button aria-pressed={internal} onClick={onClickInternal}>
          Internal ({internalIds.length})
        </button>
      </nav>
      {internal ? (
        <p>
          Internal sample IDs are separate from bank slots. Paths can repeat.
        </p>
      ) : (
        <nav aria-label="Banks">
          {banks.map(({ name, used, ids }, position) => (
            <button
              key={name}
              aria-label={`Bank ${name}, ${used} of ${ids.length} occupied`}
              aria-pressed={position === index}
              onClick={() => setIndex(position)}
            >
              <b>{name}</b>
              <span>
                {used}/{ids.length}
              </span>
            </button>
          ))}
        </nav>
      )}
      {ids.length ? (
        <Scroll key={label} role="region" aria-label={label} tabIndex={0}>
          <table aria-label={label}>
            <thead>
              <tr>
                <th>{internal ? 'ID' : 'Slot'}</th>
                <th>Sample</th>
                <th>Folder</th>
              </tr>
            </thead>
            <tbody>
              {ids.map((id) => {
                const path = samples[id]
                const split = path?.lastIndexOf('/') ?? -1

                return (
                  <tr key={id} data-empty={!path} title={path}>
                    <th scope="row">{id.toString().padStart(3, '0')}</th>
                    <td>{path ? path.slice(split + 1) : 'Empty'}</td>
                    <td>{split < 0 ? '' : path.slice(0, split)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Scroll>
      ) : (
        <p>No internal samples in this project.</p>
      )}
    </Panel>
  )
}
