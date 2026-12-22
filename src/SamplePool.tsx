import styled from '@emotion/styled'
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

import Button from './Button'
import type { ReferenceIndex, Replacement } from './bridge'
import Details from './Details'
import Preview from './Preview'
import { displayCardPath } from './usage'
import { wavetableRows } from './wavetables'
import { type Filter, filters, poolRows } from './poolRows'
import { type Pool, getBanks, slotNumber } from './banks'

type Props = {
  project: string
  references?: ReferenceIndex
  pool: Pool
  changes: Replacement[]
  editingBusy: boolean
  onReplace?: (id: number) => void
}

const Panel = styled.section`
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  gap: 10px;

  > nav {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  > nav button {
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

const Content = styled.div`
  display: flex;
  flex: 1;
  min-height: 0;
  gap: 10px;

  @media (max-width: 790px) and (min-height: 570px) {
    flex-direction: column;
  }
`

const Scroll = styled.div`
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  scroll-padding-top: 26px;
  background: var(--bg-canvas);
  border: 1px solid var(--border-canvas);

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

  tbody tr {
    user-select: text;
    -webkit-user-select: text;

    &:hover {
      background: var(--accent-modified-hover);
    }

    &[aria-selected='true'] {
      background: var(--accent-selected);
      box-shadow: inset 2px 0 var(--accent);
    }
  }
`

export default function SamplePool({
  pool,
  references,
  project,
  changes,
  onReplace,
  editingBusy,
}: Props) {
  const [view, setView] = useState<'banks' | 'internal' | 'waves'>('banks')
  const [filter, setFilter] = useState<Filter>('All')
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState<number>()
  const activeRow = useRef<HTMLTableRowElement>(null)
  const banks = getBanks(pool.slots)
  const bank = banks[index]
  const wave = view === 'waves'
  const internal = view === 'internal'
  const kind = wave ? 'wavetable' : 'sample'
  const samples = wave ? pool.wavetables : internal ? pool.internal : pool.slots
  const internalIds = Object.keys(pool.internal).map(Number)
  const rows = wave
    ? wavetableRows(pool)
    : poolRows(pool, kind, internal ? internalIds : bank.ids)
  const ids = rows[filter]
  const label = wave
    ? 'Wavetables'
    : internal
      ? 'Internal samples'
      : `Bank ${bank.name}`

  const path = selected === undefined ? undefined : samples[selected]

  const replacement = changes.find((change) => change.id === selected)

  const onArrow = useEffectEvent((event: KeyboardEvent) => {
    const down = event.key === 'ArrowDown'
    const editable =
      event.target instanceof HTMLElement &&
      (event.target.isContentEditable ||
        event.target.matches('input, select, textarea'))

    if (
      (!down && event.key !== 'ArrowUp') ||
      !ids.length ||
      document.querySelector('dialog[open]') ||
      editable ||
      event.defaultPrevented ||
      event.isComposing ||
      event.shiftKey ||
      event.altKey ||
      event.ctrlKey
    ) {
      return
    }

    event.preventDefault()
    const last = ids.length - 1

    if (event.metaKey) {
      setSelected(ids[down ? last : 0])
    } else if (selected === undefined) {
      setSelected(ids[down ? 0 : last])
    } else {
      const next = ids.indexOf(selected) + (down ? 1 : -1)
      setSelected(ids[Math.max(0, Math.min(last, next))])
    }
  })

  useEffect(function navigateRows() {
    function onKeyDown(event: KeyboardEvent) {
      onArrow(event)
    }

    window.addEventListener('keydown', onKeyDown)

    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useLayoutEffect(
    function revealRow() {
      activeRow.current?.scrollIntoView({
        block: 'nearest',
      })
    },
    [selected],
  )

  function onClickRow(id: number, row: HTMLTableRowElement) {
    const selection = window.getSelection()
    const selectingRowText =
      selection?.isCollapsed === false &&
      Boolean(selection.anchorNode && row.contains(selection.anchorNode))

    if (!selectingRowText) {
      setSelected(id)
    }
  }

  function onClickBank(position: number) {
    if (position !== index) {
      setSelected(undefined)
      setIndex(position)
    }
  }

  function onClickView(next: typeof view) {
    if (next !== view) {
      setSelected(undefined)
      setFilter('All')
      setView(next)
    }
  }

  return (
    <Panel>
      <Preview
        kind={kind}
        slot={path ? selected : undefined}
        path={path}
        pending={Boolean(replacement) && !wave && !internal}
        action={
          onReplace &&
          !wave &&
          !internal && (
            <Button
              aria-label="Replace sample"
              disabled={editingBusy || selected === undefined || !path}
              onClick={() => {
                if (selected !== undefined && path) {
                  onReplace(selected)
                }
              }}
            >
              Replace…
            </Button>
          )
        }
      />
      <nav aria-label="Sample views">
        <button
          aria-pressed={view === 'banks'}
          onClick={() => onClickView('banks')}
        >
          Sample pool ({Object.keys(pool.slots).length})
        </button>
        <button aria-pressed={internal} onClick={() => onClickView('internal')}>
          Internal ({internalIds.length})
        </button>
        <button aria-pressed={wave} onClick={() => onClickView('waves')}>
          Wavetables ({Object.keys(pool.wavetables).length})
        </button>
      </nav>
      {!wave &&
        (internal ? (
          <p>
            Internal sample IDs are separate from bank slots. Paths can repeat.
          </p>
        ) : (
          <nav aria-label="Banks">
            {banks.map(({ name, used, capacity }, position) => (
              <button
                key={name}
                aria-label={`Bank ${name}, ${used} of ${capacity} occupied`}
                aria-pressed={position === index}
                onClick={() => onClickBank(position)}
              >
                <b>{name}</b>
                <span>
                  {used}/{capacity}
                </span>
              </button>
            ))}
          </nav>
        ))}
      <nav aria-label={wave ? 'Wavetable filters' : 'Sample filters'}>
        {filters.map((name) => (
          <button
            key={name}
            aria-pressed={filter === name}
            onClick={() => {
              if (filter !== name) {
                setSelected(undefined)
                setFilter(name)
              }
            }}
          >
            {name === 'Unused' && pool.usage.limitations.length
              ? 'Unconfirmed'
              : name}{' '}
            ({rows[name].length})
          </button>
        ))}
      </nav>
      <Content>
        {ids.length ? (
          <Scroll key={label + filter} role="region" aria-label={label}>
            <table aria-label={label}>
              <thead>
                <tr>
                  <th>{internal ? 'ID' : 'Slot'}</th>
                  <th>{wave ? 'Wavetable' : 'Sample'}</th>
                  <th title="Pattern usage in this project">Usage</th>
                  {!wave && <th>Folder</th>}
                </tr>
              </thead>
              <tbody>
                {ids.map((id) => {
                  const path = samples[id] && displayCardPath(samples[id])
                  const indicator = rows.indicator[id]
                  const split = path?.lastIndexOf('/') ?? -1

                  return (
                    <tr
                      key={id}
                      data-empty={!path}
                      ref={selected === id ? activeRow : undefined}
                      aria-selected={selected === id}
                      title={path}
                      onClick={(event) => onClickRow(id, event.currentTarget)}
                    >
                      <th scope="row">{internal ? id : slotNumber(id)}</th>
                      <td>
                        {path
                          ? path.slice(split + 1)
                          : id === 0
                            ? 'Off'
                            : 'Empty'}
                      </td>
                      <td data-usage={indicator} title={rows.status[id]}>
                        {rows.status[id]}
                      </td>
                      {!wave && (
                        <td>{split < 0 ? '' : path.slice(0, split)}</td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </Scroll>
        ) : (
          <p>{wave ? 'No matching wavetables.' : 'No matching samples.'}</p>
        )}
        {selected !== undefined && (path || rows.status[selected]) && (
          <Details
            project={project}
            references={references}
            kind={kind}
            key={selected}
            pool={pool}
            id={selected}
          />
        )}
      </Content>
    </Panel>
  )
}
