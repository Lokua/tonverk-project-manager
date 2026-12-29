import styled from '@emotion/styled'
import { useLayoutEffect, useRef } from 'react'

import {
  type Patterns,
  type Spot,
  audioTracks,
  countTrigs,
  isSameSpot,
  nameOf,
  patternLabel,
  placeLabel,
  trackIds,
  trackKind,
  trackState,
} from '../project/patterns'
import TrackMark from './TrackMark'

const Scroll = styled.div`
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  scroll-padding-top: 26px;
  background: var(--bg-canvas);
  border-top: 1px solid var(--border-canvas);

  /* The selected row shows where the keyboard is. */
  &:focus-visible {
    outline: none;
  }

  table {
    width: 100%;
    font-size: 11px;
    text-align: left;
    border-spacing: 0;
  }

  th,
  td {
    height: 25px;
    padding: 0 8px;
    white-space: nowrap;
    border-bottom: 1px solid var(--border-color);

    &:first-of-type {
      padding-left: 12px;
    }
  }

  /* Name takes the spare width. The tracks keep theirs. */
  td[data-name] {
    width: 100%;
    max-width: 0;
    padding-left: 8px;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  [data-track] {
    width: 19px;
    min-width: 19px;
    padding: 0 1px;
    font-size: 9px;
    text-align: center;
  }

  /* Audio, bus, send FX and mix tracks can't trade places. */
  [data-first='true'] {
    width: 26px;
    min-width: 26px;
    padding-left: 8px;
  }

  [data-track]:last-child {
    width: 34px;
    padding-right: 8px;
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

  tbody tr {
    cursor: default;
    user-select: none;
    -webkit-user-select: none;

    &:hover {
      background: var(--row-hover);
    }

    &[data-empty='true'],
    &[data-empty='true'] th {
      color: color-mix(in srgb, var(--text-color) 70%, var(--bg-canvas));
    }

    &[aria-selected='true'] {
      background: var(--row-selected);
    }

    &[data-target='true'] {
      background: light-dark(var(--row-hover), var(--accent-expanded));
      box-shadow: inset 2px 0 var(--accent);
    }
  }
`

type Props = {
  patterns: Patterns['patterns']
  ids: number[]
  label: string
  selected?: Spot
  target?: Spot
  // Whether the selection is on its way to another place.
  isMoving: boolean
  // What the pointer picks: a row, a track, or whichever it is on.
  picks: 'pattern' | 'track' | 'any'
  onPick: (spot: Spot) => void
  onPoint: (spot?: Spot) => void
}

export default function PatternGrid({
  patterns,
  ids,
  label,
  selected,
  target,
  isMoving,
  picks,
  onPick,
  onPoint,
}: Props) {
  const activeRow = useRef<HTMLTableRowElement>(null)
  const active = target?.pattern ?? selected?.pattern

  useLayoutEffect(
    function revealActiveRow() {
      activeRow.current?.scrollIntoView({
        block: 'nearest',
      })
    },
    [active],
  )

  return (
    <Scroll
      role="region"
      aria-label={label}
      tabIndex={0}
      onMouseLeave={() => {
        onPoint(undefined)
      }}
    >
      <table aria-label={label}>
        <thead>
          <tr>
            <th scope="col">Slot</th>
            <th scope="col">Name</th>
            <th scope="col">BPM</th>
            {trackIds.map((track) => (
              <th
                key={track}
                scope="col"
                data-track
                data-first={isFirstOfKind(track)}
                title={
                  track < audioTracks
                    ? `T${track + 1} · Audio`
                    : `T${track + 1} · ${trackKind(track)}`
                }
              >
                {trackHeading(track)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ids.map((id) => {
            const pattern = patterns[id]
            const row: Spot = {
              pattern: id,
              track: null,
            }

            return (
              <tr
                key={id}
                ref={id === active ? activeRow : undefined}
                data-empty={!pattern}
                data-target={isSameSpot(target, row)}
                aria-selected={isSameSpot(selected, row)}
                onClick={() => {
                  if (picks !== 'track') {
                    onPick(row)
                  }
                }}
                onMouseMove={() => {
                  if (picks === 'pattern' && !isSameSpot(target, row)) {
                    onPoint(row)
                  }
                }}
              >
                <th scope="row">{patternLabel(id)}</th>
                <td data-name title={pattern && nameOf(pattern)}>
                  {pattern ? nameOf(pattern) : '—'}
                </td>
                <td>{pattern?.bpm}</td>
                {trackIds.map((track) => {
                  const spot = {
                    pattern: id,
                    track,
                  }
                  const isSelected = isSameSpot(selected, spot)
                  const contents = pattern?.tracks[track]
                  const trigs = contents?.trigs
                    ? ` · ${countTrigs(contents.trigs)}`
                    : ''
                  const name = `${placeLabel(spot)} · ${trackKind(track, contents)}${trigs}`
                  const isBlocked =
                    picks === 'track' && (track >= audioTracks || !pattern)

                  return (
                    <td
                      key={track}
                      data-track
                      data-first={isFirstOfKind(track)}
                    >
                      <TrackMark
                        type="button"
                        aria-label={name}
                        title={name}
                        data-state={trackState(contents)}
                        data-target={isSameSpot(target, spot)}
                        data-moving={isMoving && isSelected}
                        aria-pressed={isSelected}
                        disabled={isBlocked}
                        // Rows and their track buttons share the arrow keys.
                        tabIndex={-1}
                        onClick={(event) => {
                          if (picks !== 'pattern') {
                            event.stopPropagation()
                            onPick(spot)
                          }
                        }}
                        onMouseMove={() => {
                          if (picks === 'track' && !isSameSpot(target, spot)) {
                            onPoint(spot)
                          }
                        }}
                      />
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
    </Scroll>
  )
}

function isFirstOfKind(track: number) {
  return [8, 12, 15].includes(track)
}

function trackHeading(track: number) {
  if (track < audioTracks) {
    return track + 1
  }

  if (track < 12) {
    return `B${track - 7}`
  }

  return track < 15 ? `S${track - 11}` : 'M'
}
