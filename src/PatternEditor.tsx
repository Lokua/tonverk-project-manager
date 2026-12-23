import styled from '@emotion/styled'
import { useEffect, useEffectEvent, useState } from 'react'

import BankButton from './BankButton'
import PatternClearPanel from './PatternClearPanel'
import PatternDetails from './PatternDetails'
import PatternGrid from './PatternGrid'
import PatternPlacePanel from './PatternPlacePanel'
import TrackMark from './TrackMark'
import Work from './Work'
import type { Pool } from './banks'
import { type Edits, applyEdits } from './edits'
import {
  type PatternEdit,
  type Patterns,
  type Spot,
  addPatternEdit,
  addTrackFiles,
  applyPatternEdits,
  audioTracks,
  bankSize,
  getPatternBanks,
  isSameSpot,
  trackIds,
  trackState,
} from './patterns'

const Slots = styled.section`
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;

  > nav {
    display: flex;
    flex: none;
    gap: 4px;
    padding: 8px;
  }

  > nav span {
    color: var(--quiet-text);
  }
`

const Legend = styled.p`
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin: 0;
  padding: 4px 12px;
  font-size: 10px;
  color: var(--quiet-text);
  border-top: 1px solid var(--border-color);

  > span {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
`

// Same size and background as in the grid, so the colors look the same.
const LegendMark = styled(TrackMark.withComponent('i'))`
  width: 21px;
  height: 21px;
  background: var(--bg-canvas);
  border: 2px solid var(--bg-canvas);
  border-radius: 4px;
  pointer-events: none;
`

type Action = 'move' | 'copy' | 'clear'

type Props = {
  // The patterns as they were last saved.
  patterns: Patterns
  pool: Pool
  edits: Edits
  editable: boolean
  busy: boolean
  onEdit: (update: (edits: Edits) => Edits) => void
}

export default function PatternEditor({
  patterns: saved,
  pool,
  edits,
  editable,
  busy,
  onEdit,
}: Props) {
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState<Spot>()
  const [requested, setRequested] = useState<Action>()
  const [target, setTarget] = useState<Spot>()

  const state = applyPatternEdits(
    addTrackFiles(saved, applyEdits(pool, edits)),
    edits.patterns,
  )
  const banks = getPatternBanks(state)
  const bank = banks[index]
  // Undo can empty the selection while an action is open.
  const action = editable && hasContents(selected) ? requested : undefined
  const isPlacing = action === 'move' || action === 'copy'
  const isTrackMove = action === 'move' && selected?.track !== null
  const placement = isPlacing ? getPlacement(target) : undefined

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const isOnControl =
      event.target instanceof HTMLElement &&
      event.target.closest('aside, header, nav, dialog')
    const isTyping =
      event.target instanceof HTMLElement && event.target.matches('input')

    if (
      document.querySelector('dialog[open]') ||
      isTyping ||
      event.isComposing ||
      event.shiftKey ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    ) {
      return
    }

    const steps: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    }
    const step = steps[event.key]

    if (step && action !== 'clear') {
      event.preventDefault()
      onStep(...step)
    } else if (event.key === 'Escape' && action) {
      event.preventDefault()
      onStop()
    } else if (event.key === 'Enter' && isPlacing && !isOnControl) {
      event.preventDefault()

      if (target && !event.repeat) {
        onPlace(target)
      }
    }
  })

  useEffect(function listenForKeys() {
    window.addEventListener('keydown', onKey)

    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  function hasContents(spot?: Spot) {
    const pattern = spot && state.patterns[spot.pattern]

    if (!spot || !pattern) {
      return false
    }

    const isAudio = spot.track !== null && spot.track < audioTracks

    return !isAudio || trackState(pattern.tracks[spot.track ?? 0]) !== 'none'
  }

  // Return the edit that placing the selection there makes, if it's allowed.
  function getPlacement(to?: Spot): PatternEdit | undefined {
    if (!selected || !to || isSameSpot(selected, to)) {
      return undefined
    }

    if (selected.track === null) {
      return {
        type: action === 'copy' ? 'copy' : 'move',
        from: selected.pattern,
        to: to.pattern,
      }
    }

    if (to.track === null || !state.patterns[to.pattern]) {
      return undefined
    }

    return {
      type: 'moveTrack',
      from: {
        pattern: selected.pattern,
        track: selected.track,
      },
      to: {
        pattern: to.pattern,
        track: to.track,
      },
    }
  }

  function onStep(rows: number, columns: number) {
    const current = (isPlacing ? target : undefined) ?? selected

    if (!current) {
      onSelect({
        pattern: bank.ids[0],
        track: null,
      })
      return
    }

    const isOnBank = bank.ids.includes(current.pattern)
    const row = isOnBank ? current.pattern % bankSize : 0
    const nextRow = Math.max(0, Math.min(bankSize - 1, row + rows))
    const next: Spot = {
      pattern: bank.ids[nextRow],
      track: stepTrack(current.track, columns),
    }

    if (isPlacing) {
      setTarget(next)
    } else {
      onSelect(next)
    }
  }

  // The whole pattern comes before its first track.
  function stepTrack(track: number | null, columns: number) {
    if (isPlacing && !isTrackMove) {
      return null
    }

    const first = isTrackMove ? 0 : -1
    const last = isTrackMove ? audioTracks - 1 : trackIds.length - 1
    const next = Math.max(first, Math.min(last, (track ?? -1) + columns))

    return next < 0 ? null : next
  }

  function onSelect(spot: Spot) {
    setSelected(spot)
    setIndex(Math.floor(spot.pattern / bankSize))
    setRequested(undefined)
    setTarget(undefined)
  }

  function onPick(spot: Spot) {
    if (isPlacing) {
      onPlace(spot)
    } else {
      onSelect(spot)
    }
  }

  function onPlace(spot: Spot) {
    const edit = getPlacement(spot)

    if (edit && !busy) {
      onAdd(edit)
      onSelect(spot)
    }
  }

  function onAdd(edit: PatternEdit) {
    onEdit((current) => ({
      ...current,
      patterns: addPatternEdit(saved, current.patterns, edit),
    }))
  }

  function onStop() {
    setRequested(undefined)
    setTarget(undefined)

    if (selected) {
      setIndex(Math.floor(selected.pattern / bankSize))
    }
  }

  function onPoint(spot?: Spot) {
    if (isPlacing) {
      setTarget(isSameSpot(spot, selected) ? undefined : spot)
    }
  }

  function getPicks() {
    if (isTrackMove) {
      return 'track'
    }

    return isPlacing ? 'pattern' : 'any'
  }

  function renderPane() {
    if (selected && isPlacing) {
      return (
        <PatternPlacePanel
          state={state}
          selected={selected}
          verb={action === 'copy' ? 'Copy' : 'Move'}
          edit={placement}
          onCancel={onStop}
        />
      )
    }

    if (selected && action === 'clear') {
      return (
        <PatternClearPanel
          state={state}
          selected={selected}
          busy={busy}
          onClear={(edit) => {
            onAdd(edit)
            onStop()
          }}
          onCancel={onStop}
        />
      )
    }

    return (
      <PatternDetails
        patterns={state.patterns}
        selected={selected}
        editable={editable}
        busy={busy}
        onSelect={onSelect}
        onEdit={onAdd}
        onMove={() => {
          setRequested('move')
        }}
        onCopy={() => {
          setRequested('copy')
        }}
        onClear={() => {
          setRequested('clear')
        }}
      />
    )
  }

  return (
    <Work>
      <Slots aria-label="Patterns">
        <nav aria-label="Pattern banks">
          {banks.map(({ name, used }, position) => (
            <BankButton
              key={name}
              type="button"
              aria-label={`Bank ${name}, ${used} of ${bankSize} patterns`}
              aria-pressed={position === index}
              data-vacant={used === 0}
              onClick={() => {
                setIndex(position)
                setTarget(undefined)
              }}
            >
              <b>{name}</b>
              <span>{used}</span>
            </BankButton>
          ))}
        </nav>
        <PatternGrid
          key={bank.name}
          patterns={state.patterns}
          ids={bank.ids}
          label={`Patterns in bank ${bank.name}`}
          selected={selected}
          target={placement && target}
          isMoving={isTrackMove}
          picks={getPicks()}
          onPick={onPick}
          onPoint={onPoint}
        />
        <Legend>
          <span>
            <LegendMark data-state="trigs" aria-hidden="true" />
            Track has trigs
          </span>
          <span>
            <LegendMark data-state="sound" aria-hidden="true" />
            Sound loaded, no trigs
          </span>
          <span>
            <LegendMark data-state="none" aria-hidden="true" />
            Empty
          </span>
        </Legend>
      </Slots>
      {renderPane()}
    </Work>
  )
}
