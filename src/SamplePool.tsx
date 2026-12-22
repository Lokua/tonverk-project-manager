import styled from '@emotion/styled'
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

import Button from './Button'
import Details from './Details'
import Player from './Player'
import MovePanel from './MovePanel'
import ReplacePanel from './ReplacePanel'
import {
  type AudioKind,
  type Pool,
  formatSlot,
  getBanks,
  slotNumber,
} from './banks'
import type { ReferenceIndex } from './bridge'
import { folderOf } from './cardFiles'
import {
  type Edits,
  type Note,
  applyEdits,
  assignSlot,
  getClearDisabledReason,
  describeImpact,
  describeTag,
  exchangeSlots,
  hasNewFile,
  listNotes,
  originOf,
} from './edits'
import { type Filter, filters, poolRows } from './poolRows'
import { cardPath, displayCardPath } from './usage'
import { wavetableIds, wavetableRows } from './wavetables'
import type { Preferences } from './preferences'
import type { AudioSource } from './preview/useAudioBuffer'

type Props = {
  project: string
  references?: ReferenceIndex
  // The project as it was last saved.
  pool: Pool
  edits: Edits
  editable: boolean
  busy: boolean
  preferences: Preferences
  onChangePreferences: (changes: Partial<Preferences>) => void
  onEdit: (update: (edits: Edits) => Edits) => void
  renderTopBar: (views: ReactNode) => ReactNode
}

type View = 'banks' | 'internal' | 'waves'

// A destination the pointer or the arrow keys are on.
type Target = {
  id: number
  byKey: boolean
}

type Browser = {
  folder: string
  query: string
  candidate?: string
  hear: 'current' | 'new'
}

const Work = styled.div`
  display: grid;
  flex: 1;
  min-height: 0;
  grid-template-columns: minmax(0, 1fr) clamp(236px, 38%, 420px);
  grid-template-rows: minmax(0, 1fr);
`

const Slots = styled.section`
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;

  > nav {
    display: flex;
    flex: none;
    gap: 4px;
    padding: 8px 8px 0;

    &:last-of-type {
      padding-bottom: 8px;
    }
  }

  button > span {
    color: var(--quiet-text);
  }

  > p {
    margin: 0;
    padding: 14px;
    color: var(--quiet-text);
  }

  @media (max-width: 760px) {
    nav[aria-label='Usage filters'] button {
      padding: 0 6px;
    }

    nav[aria-label='Usage filters'] span {
      display: none;
    }
  }
`

const BankButton = styled(Button)`
  display: grid;
  flex: 1;
  align-content: center;
  gap: 3px;
  height: 36px;
  padding: 0;
  font-size: 13px;

  span {
    font-size: 10px;
  }

  &[aria-pressed='true'] b {
    color: var(--accent);
  }

  &[data-vacant='true'] b {
    font-weight: normal;
    color: var(--quiet-text);
  }
`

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

export default function SamplePool({
  pool: saved,
  references,
  project,
  edits,
  editable,
  busy,
  preferences,
  onChangePreferences,
  onEdit,
  renderTopBar,
}: Props) {
  const [view, setView] = useState<View>('banks')
  const [filter, setFilter] = useState<Filter>('All')
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState<number>()
  const [browser, setBrowser] = useState<Browser>()
  // While moving, the selected slot is the one being moved.
  const [moving, setMoving] = useState(false)
  const [target, setTarget] = useState<Target>()
  // Samples and wavetables usually live in different folders.
  const [lastFolders, setLastFolders] = useState<
    Partial<Record<AudioKind, string>>
  >({})
  const [playRequest, setPlayRequest] = useState(0)
  const { playOnSelect } = preferences
  const pointer = useRef('')
  const activeRow = useRef<HTMLTableRowElement>(null)
  const targetRow = useRef<HTMLTableRowElement>(null)

  const pool = applyEdits(saved, edits)
  const banks = getBanks(pool.slots)
  const bank = banks[index]
  const wave = view === 'waves'
  const internal = view === 'internal'
  const inBank = view === 'banks'
  const kind = wave ? 'wavetable' : 'sample'
  const samples = wave ? pool.wavetables : internal ? pool.internal : pool.slots
  const internalIds = Object.keys(pool.internal).map(Number)
  const rows = wave
    ? wavetableRows(pool)
    : poolRows(pool, kind, internal ? internalIds : bank.ids)
  const ids = rows[filter]
  const slotIds = wave ? wavetableIds : bank.ids
  const label = wave
    ? 'Wavetables'
    : internal
      ? 'Internal samples'
      : `Bank ${bank.name}`
  const path = selected === undefined ? undefined : samples[selected]
  const isMoving = moving && editable && !internal && path !== undefined
  const highlighted = isMoving ? (target?.id ?? selected) : selected
  const keyTarget = isMoving && target?.byKey ? target.id : undefined
  const isEditable = !internal && selected !== undefined && selected !== 0
  const missing = isMissing(selected)
  const candidate = browser?.candidate
  const canCompare =
    path !== undefined &&
    !missing &&
    candidate !== undefined &&
    candidate !== cardPath(path)
  const hearNew = browser?.hear === 'new' && candidate !== undefined

  const onArrow = useEffectEvent((event: KeyboardEvent) => {
    const down = event.key === 'ArrowDown'
    const editable =
      event.target instanceof HTMLElement &&
      (event.target.isContentEditable ||
        event.target.matches(
          'input:not([type=checkbox], [type=range]), select, textarea',
        ))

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
      onMoveTo(ids[down ? last : 0])
    } else if (selected === undefined) {
      onMoveTo(ids[down ? 0 : last])
    } else {
      const next = ids.indexOf(selected) + (down ? 1 : -1)
      onMoveTo(ids[Math.max(0, Math.min(last, next))])
    }
  })

  useEffect(function navigateRows() {
    window.addEventListener('keydown', onArrow)

    return () => {
      window.removeEventListener('keydown', onArrow)
    }
  }, [])

  useLayoutEffect(
    function revealSelectedRow() {
      activeRow.current?.scrollIntoView({
        block: 'nearest',
      })
    },
    [selected, index, filter],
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

  function isMissing(id?: number) {
    const list = wave ? pool.missingWavetables : pool.missingSamples

    return id !== undefined && list.includes(id)
  }

  function audition() {
    setPlayRequest((previous) => previous + 1)
  }

  function onSelect(id?: number) {
    setSelected(id)
    const next = id === undefined ? undefined : samples[id]

    if (browser && id !== selected) {
      setBrowser({
        folder: next ? folderOf(cardPath(next)) : browser.folder,
        query: next ? '' : browser.query,
        hear: 'current',
      })
    }
  }

  function onPickRow(id: number) {
    if (isMoving) {
      onExchange(id)
      return
    }

    onSelect(id)

    if (browser && id === selected) {
      setBrowser({
        ...browser,
        hear: 'current',
      })
    }

    if (playOnSelect) {
      audition()
    }
  }

  function onMoveTo(id: number) {
    if (id !== selected) {
      onPickRow(id)
    }
  }

  function onClickBank(position: number) {
    if (position !== index) {
      if (isMoving) {
        setTarget(undefined)
      } else {
        onSelect(undefined)
      }
      setIndex(position)
    }
  }

  // Select a slot in any bank and make sure its row is listed.
  function onGoTo(id: number) {
    onSelect(id)

    if (inBank) {
      setIndex(Math.floor(id / bank.ids.length))
    }

    setFilter('All')
  }

  function onExchange(to: number) {
    if (busy || !to || to === selected || selected === undefined) {
      return
    }

    onEdit((edits) => exchangeSlots(edits, saved, kind, selected, to))
    onStopMoving()
    onGoTo(to)
  }

  function onStartMoving() {
    setMoving(true)
    setTarget(undefined)
  }

  function onStopMoving() {
    setMoving(false)
    setTarget(undefined)
  }

  function onCancelMoving() {
    onStopMoving()

    if (selected !== undefined) {
      onGoTo(selected)
    }
  }

  // Scrolling with the arrow keys can put another row under a still pointer.
  // Only follow the pointer when it moves.
  function onPointRow(id: number, x: number, y: number) {
    const position = `${x},${y}`

    if (position === pointer.current) {
      return
    }

    pointer.current = position

    if (target?.id !== id) {
      setTarget(id === selected ? undefined : { id, byKey: false })
    }
  }

  function onStepTarget(direction: 1 | -1, toEnd: boolean) {
    const last = ids.length - 1
    const current = highlighted === undefined ? -1 : ids.indexOf(highlighted)
    const next = toEnd
      ? direction === 1
        ? last
        : 0
      : Math.max(0, Math.min(last, current + direction))

    if (ids.length) {
      setTarget({
        id: ids[next],
        byKey: true,
      })
    }
  }

  function onClear() {
    if (selected !== undefined) {
      onEdit((edits) => assignSlot(edits, saved, kind, selected, null))
    }
  }

  function onRevert(note: Note) {
    onEdit(note.revert)

    if (note.goTo !== undefined) {
      onGoTo(note.goTo)
    }
  }

  function onClickView(next: View) {
    if (next !== view) {
      setSelected(undefined)
      setBrowser(undefined)
      onStopMoving()
      setFilter('All')
      setView(next)
    }
  }

  function onClickFilter(next: Filter) {
    if (isMoving) {
      setTarget(undefined)
    } else if (selected !== undefined && !rows[next].includes(selected)) {
      onSelect(undefined)
    }

    setFilter(next)
  }

  function onStartBrowsing() {
    // Start an empty slot where the last search ended, or near its neighbors.
    const neighbor = slotIds
      .filter((id) => selected !== undefined && id < selected && samples[id])
      .pop()
    const nearby =
      neighbor === undefined ? '' : folderOf(cardPath(samples[neighbor]))

    setBrowser({
      folder: path ? folderOf(cardPath(path)) : (lastFolders[kind] ?? nearby),
      query: '',
      hear: 'current',
    })
  }

  function onStopBrowsing() {
    setLastFolders({
      ...lastFolders,
      [kind]: browser?.folder,
    })
    setBrowser(undefined)
  }

  function onUse(file: string) {
    if (selected !== undefined) {
      onEdit((edits) => assignSlot(edits, saved, kind, selected, file))

      // The slot is no longer empty, so keep its row in view.
      if (filter === 'Empty') {
        setFilter('All')
      }
    }
  }

  function onPick(file: string) {
    setBrowser((previous) => {
      return (
        previous && {
          ...previous,
          candidate: file,
          hear: 'new',
        }
      )
    })

    if (playOnSelect) {
      audition()
    }
  }

  function onHear(hear: Browser['hear']) {
    if (browser) {
      setBrowser({
        ...browser,
        hear,
      })
      audition()
    }
  }

  function getSource(): AudioSource | undefined {
    if (hearNew) {
      return {
        kind,
        path: candidate,
      }
    }

    if (!path) {
      return undefined
    }

    // The host only knows saved slots. Play a moved sample from the slot it
    // came from, and a new file by its path.
    const isEdited = !internal && selected !== undefined
    const isNewFile = isEdited && hasNewFile(edits, kind, selected)
    const origin = isEdited ? originOf(edits, kind, selected) : selected

    return {
      kind,
      path,
      slot: isNewFile ? undefined : origin,
    }
  }

  function getTag(id: number) {
    if (internal) {
      return ''
    }

    if (isMoving && id === selected) {
      return 'moving'
    }

    if (isMoving && id !== 0 && id === target?.id) {
      return samples[id] ? 'swap' : 'move here'
    }

    return describeTag(saved, edits, kind, id)
  }

  function getImpact() {
    if (selected === undefined) {
      return 'Select a slot on the left.'
    }

    return selected === 0
      ? `${formatSlot(kind, 0)} always means Off. Choose another slot.`
      : describeImpact(saved, edits, kind, selected)
  }

  const empty = slotIds.filter((id) => id !== 0 && !samples[id])
  const nextEmpty =
    empty.find((id) => id > (selected ?? slotIds[0])) ??
    empty.find((id) => id !== selected)
  const views = [
    ['banks', 'Sample pool', Object.keys(pool.slots).length],
    ['internal', 'Internal', internalIds.length],
    ['waves', 'Wavetables', Object.keys(pool.wavetables).length],
  ] as const

  return (
    <>
      {renderTopBar(
        <nav aria-label="Sample views">
          {views.map(([name, text, count]) => (
            <Button
              key={name}
              type="button"
              aria-pressed={view === name}
              onClick={() => {
                onClickView(name)
              }}
            >
              {text} <span>{count}</span>
            </Button>
          ))}
        </nav>,
      )}
      <Work>
        <Slots aria-label={label}>
          {inBank && (
            <nav aria-label="Banks">
              {banks.map(({ name, used, capacity }, position) => (
                <BankButton
                  key={name}
                  type="button"
                  aria-label={`Bank ${name}, ${used} of ${capacity} occupied`}
                  aria-pressed={position === index}
                  data-vacant={used === 0}
                  onClick={() => {
                    onClickBank(position)
                  }}
                >
                  <b>{name}</b>
                  <span>{used}</span>
                </BankButton>
              ))}
            </nav>
          )}
          <nav aria-label="Usage filters">
            {(internal
              ? filters.filter((name) => name !== 'Empty')
              : filters
            ).map((name) => (
              <Button
                key={name}
                type="button"
                aria-pressed={filter === name}
                onClick={() => {
                  onClickFilter(name)
                }}
              >
                {name === 'Unused' && pool.usage.limitations.length
                  ? 'Unconfirmed'
                  : name}{' '}
                <span>{rows[name].length}</span>
              </Button>
            ))}
          </nav>
          {ids.length ? (
            <Scroll
              key={label + filter}
              role="region"
              aria-label={label}
              tabIndex={0}
              onMouseLeave={() => {
                if (isMoving) {
                  setTarget(undefined)
                }
              }}
            >
              <table aria-label={label}>
                <thead>
                  <tr>
                    <th scope="col">{internal ? 'ID' : 'Slot'}</th>
                    <th scope="col">{wave ? 'Wavetable' : 'Sample'}</th>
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
                          isMoving
                            ? (event) => {
                                onPointRow(id, event.screenX, event.screenY)
                              }
                            : undefined
                        }
                        onDoubleClick={
                          playOnSelect || isMoving ? undefined : audition
                        }
                      >
                        <th scope="row">{internal ? id : slotNumber(id)}</th>
                        <td>
                          {file
                            ? file.slice(split + 1)
                            : id === 0
                              ? 'Off'
                              : 'Empty'}
                          {tag && <small>{tag}</small>}
                        </td>
                        <td data-usage={rows.indicator[id]}>
                          {rows.status[id]}
                        </td>
                        <td>{file?.slice(0, split)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </Scroll>
          ) : (
            <p>
              {filter === 'Empty'
                ? wave
                  ? 'Every wavetable slot is full.'
                  : 'This bank is full.'
                : `No matching ${kind}s.`}
            </p>
          )}
        </Slots>
        {isMoving && selected !== undefined ? (
          <MovePanel
            pool={pool}
            kind={kind}
            id={selected}
            path={path}
            target={target?.id === selected ? undefined : target?.id}
            onStep={onStepTarget}
            onMove={onExchange}
            onCancel={onCancelMoving}
          />
        ) : browser ? (
          <ReplacePanel
            kind={kind}
            id={isEditable ? selected : undefined}
            path={path && cardPath(path)}
            impact={getImpact()}
            slots={samples}
            folder={browser.folder}
            query={browser.query}
            candidate={candidate}
            busy={busy}
            onChangeFolder={(folder) => {
              setBrowser({
                ...browser,
                folder,
              })
            }}
            onChangeQuery={(query) => {
              setBrowser({
                ...browser,
                query,
              })
            }}
            onPick={onPick}
            onUse={onUse}
            onNextEmpty={
              nextEmpty === undefined
                ? undefined
                : () => {
                    onGoTo(nextEmpty)
                  }
            }
            onDone={onStopBrowsing}
          />
        ) : (
          <Details
            project={project}
            references={references}
            kind={kind}
            pool={pool}
            id={selected}
            missing={missing}
            notes={isEditable ? listNotes(saved, edits, kind, selected) : []}
            busy={busy}
            clearDisabledReason={
              isEditable
                ? getClearDisabledReason(pool, kind, selected)
                : undefined
            }
            moveDisabledReason={
              pool.usage.limitations.length
                ? `Usage is incomplete, so patterns can’t follow this ${kind}`
                : undefined
            }
            onChoose={editable && isEditable ? onStartBrowsing : undefined}
            onMove={onStartMoving}
            onClear={onClear}
            onRevert={onRevert}
          />
        )}
      </Work>
      <Player
        kind={kind}
        source={getSource()}
        missing={!hearNew && missing}
        playRequest={playRequest}
        preferences={preferences}
        onChangePreferences={onChangePreferences}
        compare={
          canCompare
            ? {
                hear: hearNew ? 'new' : 'current',
                onHear,
              }
            : undefined
        }
      />
    </>
  )
}
