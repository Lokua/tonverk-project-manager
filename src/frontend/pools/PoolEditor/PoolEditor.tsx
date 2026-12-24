import styled from '@emotion/styled'
import { type ReactNode, useState } from 'react'

import Player from '../../player/Player'
import type { AudioSource } from '../../player/preview/useAudioBuffer'
import BankPicker from '../../project/BankPicker'
import { type Pools, formatSlot, getBanks } from '../../project/pools'
import type { ReferenceIndex } from '../../project/bridge'
import {
  type Edits,
  type SlotNote,
  applyEdits,
  assignSlot,
  getClearDisabledReason,
  describeImpact,
  describeTag,
  exchangeSlots,
  hasNewFile,
  listNotes,
  originOf,
} from '../../project/edits'
import { cardPath } from '../../project/usage'
import type { Preferences } from '../../project/preferences'
import SplitView from '../../shared/SplitView'
import SlotDetails from '../SlotDetails'
import SlotMovePanel from '../SlotMovePanel'
import SlotAssignPanel from '../SlotAssignPanel'
import { type Filter, poolRows } from '../poolRows'
import { wavetableIds, wavetableRows } from '../wavetables'
import PoolTable from './PoolTable'
import PoolViews, { type View } from './PoolViews'
import UsageFilters from './UsageFilters'
import useFileBrowser from './useFileBrowser'
import useRowNavigation from './useRowNavigation'
import useSlotMove from './useSlotMove'

type Props = {
  project: string
  references?: ReferenceIndex
  // The project as it was last saved.
  pools: Pools
  edits: Edits
  editable: boolean
  busy: boolean
  preferences: Preferences
  onChangePreferences: (changes: Partial<Preferences>) => void
  onEdit: (update: (edits: Edits) => Edits) => void
  renderTopBar: (views: ReactNode) => ReactNode
}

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

export default function PoolEditor({
  pools: saved,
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
  const [playRequest, setPlayRequest] = useState(0)
  const { playOnSelect } = preferences

  const pools = applyEdits(saved, edits)
  const banks = getBanks(pools.slots)
  const bank = banks[index]
  const wave = view === 'waves'
  const internal = view === 'internal'
  const inBank = view === 'banks'
  const kind = wave ? 'wavetable' : 'sample'
  const samples = wave
    ? pools.wavetables
    : internal
      ? pools.internal
      : pools.slots
  const internalIds = Object.keys(pools.internal).map(Number)
  const rows = wave
    ? wavetableRows(pools)
    : poolRows(pools, kind, internal ? internalIds : bank.ids)
  const ids = rows[filter]
  const slotIds = wave ? wavetableIds : bank.ids
  const label = wave
    ? 'Wavetables'
    : internal
      ? 'Internal samples'
      : `Bank ${bank.name}`
  const path = selected === undefined ? undefined : samples[selected]
  const isEditable = !internal && selected !== undefined && selected !== 0
  const missing = isMissing(selected)

  const move = useSlotMove({
    ids,
    selected,
    canMove: editable && !internal && path !== undefined,
  })
  const { isMoving, target } = move
  const files = useFileBrowser(kind)
  const { browser } = files
  useRowNavigation({
    ids,
    selected,
    onMoveTo,
  })

  const candidate = browser?.candidate
  const canCompare =
    path !== undefined &&
    !missing &&
    candidate !== undefined &&
    candidate !== cardPath(path)
  const hearNew = browser?.hear === 'new' && candidate !== undefined

  function isMissing(id?: number) {
    const list = wave ? pools.missingWavetables : pools.missingSamples

    return id !== undefined && list.includes(id)
  }

  function audition() {
    setPlayRequest((previous) => previous + 1)
  }

  function onSelect(id?: number) {
    setSelected(id)
    const next = id === undefined ? undefined : samples[id]

    if (id !== selected) {
      files.follow(next && cardPath(next))
    }
  }

  function onPickRow(id: number) {
    if (isMoving) {
      onExchange(id)
      return
    }

    onSelect(id)

    if (id === selected) {
      files.hear('current')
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
        move.clearTarget()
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
    move.stop()
    onGoTo(to)
  }

  function onCancelMoving() {
    move.stop()

    if (selected !== undefined) {
      onGoTo(selected)
    }
  }

  function onClear() {
    if (selected !== undefined) {
      onEdit((edits) => assignSlot(edits, saved, kind, selected, null))
    }
  }

  function onRevert(note: SlotNote) {
    onEdit(note.revert)

    if (note.goTo !== undefined) {
      onGoTo(note.goTo)
    }
  }

  function onClickView(next: View) {
    if (next !== view) {
      setSelected(undefined)
      files.close()
      move.stop()
      setFilter('All')
      setView(next)
    }
  }

  function onClickFilter(next: Filter) {
    if (isMoving) {
      move.clearTarget()
    } else if (selected !== undefined && !rows[next].includes(selected)) {
      onSelect(undefined)
    }

    setFilter(next)
  }

  function onStartBrowsing() {
    const neighbor = slotIds
      .filter((id) => selected !== undefined && id < selected && samples[id])
      .pop()

    files.open(
      path && cardPath(path),
      neighbor === undefined ? undefined : cardPath(samples[neighbor]),
    )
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
    files.pick(file)

    if (playOnSelect) {
      audition()
    }
  }

  function onHear(choice: 'current' | 'new') {
    files.hear(choice)
    audition()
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

    if (isMoving && id !== 0 && id === target) {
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
  const viewCounts = {
    banks: Object.keys(pools.slots).length,
    internal: internalIds.length,
    waves: Object.keys(pools.wavetables).length,
  }

  return (
    <>
      {renderTopBar(
        <PoolViews
          view={view}
          counts={viewCounts}
          onSelectView={onClickView}
        />,
      )}
      <SplitView>
        <Slots aria-label={label}>
          {inBank && (
            <BankPicker
              label="Banks"
              banks={banks}
              unit="occupied"
              index={index}
              onSelectBank={onClickBank}
            />
          )}
          <UsageFilters
            filter={filter}
            rows={rows}
            internal={internal}
            unconfirmed={pools.usage.limitations.length > 0}
            onSelectFilter={onClickFilter}
          />
          {ids.length ? (
            <PoolTable
              key={label + filter}
              label={label}
              kind={kind}
              internal={internal}
              ids={ids}
              rows={rows}
              samples={samples}
              selected={selected}
              highlighted={move.highlighted}
              keyTarget={move.keyTarget}
              getTag={getTag}
              onPickRow={onPickRow}
              onPointRow={isMoving ? move.pointAt : undefined}
              onDoubleClickRow={playOnSelect || isMoving ? undefined : audition}
              onLeaveRows={isMoving ? move.clearTarget : undefined}
            />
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
        {isMoving && selected !== undefined && path !== undefined ? (
          <SlotMovePanel
            pools={pools}
            kind={kind}
            id={selected}
            path={path}
            target={target === selected ? undefined : target}
            onStep={move.stepTarget}
            onMove={onExchange}
            onCancel={onCancelMoving}
          />
        ) : browser ? (
          <SlotAssignPanel
            kind={kind}
            id={isEditable ? selected : undefined}
            path={path && cardPath(path)}
            impact={getImpact()}
            slots={samples}
            folder={browser.folder}
            query={browser.query}
            candidate={candidate}
            busy={busy}
            onChangeFolder={files.changeFolder}
            onChangeQuery={files.changeQuery}
            onPick={onPick}
            onUse={onUse}
            onNextEmpty={
              nextEmpty === undefined
                ? undefined
                : () => {
                    onGoTo(nextEmpty)
                  }
            }
            onDone={files.finish}
          />
        ) : (
          <SlotDetails
            project={project}
            references={references}
            kind={kind}
            pools={pools}
            id={selected}
            missing={missing}
            notes={isEditable ? listNotes(saved, edits, kind, selected) : []}
            busy={busy}
            clearDisabledReason={
              isEditable
                ? getClearDisabledReason(pools, kind, selected)
                : undefined
            }
            moveDisabledReason={
              pools.usage.limitations.length
                ? `Usage is incomplete, so patterns can’t follow this ${kind}`
                : undefined
            }
            onChoose={editable && isEditable ? onStartBrowsing : undefined}
            onMove={move.start}
            onClear={onClear}
            onRevert={onRevert}
          />
        )}
      </SplitView>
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
