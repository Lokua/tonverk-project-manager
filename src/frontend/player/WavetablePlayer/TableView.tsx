import styled from '@emotion/styled'
import { useMemo, type KeyboardEvent, type PointerEvent } from 'react'

import Waveform from '../Waveform'
import WaveformCanvas from '../WaveformCanvas'
import type { Wavetable } from '../preview/wavetable'

const Table = styled(Waveform)`
  cursor: crosshair;
  touch-action: none;

  &:focus-visible {
    outline: 1px solid var(--accent);
  }

  > .highlight {
    position: absolute;
    inset-block: 0;
    background: var(--accent-selected);
  }

  > .numbers {
    position: absolute;
    inset: 0;
    display: flex;
    color: var(--quiet-text);
    font-size: 9px;
    pointer-events: none;

    > span {
      display: flex;
      flex: 1 1 0;
      align-items: end;
      justify-content: center;
      min-width: 0;
      padding-bottom: 2px;
      text-shadow: 0 0 3px var(--bg-canvas);
      white-space: nowrap;

      & + span {
        border-left: 1px solid var(--border-color);
      }
    }
  }
`

type Props = {
  table: Wavetable
  position: number
  onMove: (position: number) => void
}

export default function TableView({ table, position, onMove }: Props) {
  const { samples, count } = table
  const channels = useMemo(() => [samples], [samples])
  // Each wave fills one column, and its position is the column's center.
  const width = 100 / count
  const left = position * width

  function readPosition(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()

    return ((event.clientX - bounds.left) / bounds.width) * count - 0.5
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button === 0) {
      event.currentTarget.setPointerCapture(event.pointerId)
      onMove(Math.round(readPosition(event)))
    }
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      onMove(readPosition(event))
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const next = getSteppedPosition(event.key, position, count)

    if (next !== undefined) {
      event.preventDefault()
      onMove(next)
    }
  }

  return (
    <Table
      role="slider"
      tabIndex={0}
      aria-label="Wave"
      aria-valuemin={1}
      aria-valuemax={count}
      aria-valuenow={position + 1}
      aria-valuetext={`Wave ${Number((position + 1).toFixed(2))} of ${count}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onKeyDown={onKeyDown}
    >
      <b
        className="highlight"
        style={{
          left: `${left}%`,
          width: `${width}%`,
        }}
      />
      <WaveformCanvas channels={channels} label="Wavetable" />
      <div className="numbers" aria-hidden="true">
        {Array.from(
          {
            length: count,
          },
          (_, index) => (
            <span key={index}>{formatWaveNumber(index + 1, count)}</span>
          ),
        )}
      </div>
      <i
        style={{
          left: `${left + width / 2}%`,
        }}
      />
    </Table>
  )
}

function getSteppedPosition(key: string, position: number, count: number) {
  switch (key) {
    case 'ArrowLeft':
      return Math.ceil(position) - 1
    case 'ArrowRight':
      return Math.floor(position) + 1
    case 'Home':
      return 0
    case 'End':
      return count - 1
    default:
      return undefined
  }
}

// Large tables only have room for the first number and every eighth.
function formatWaveNumber(number: number, count: number) {
  const fits = count <= 16 || number === 1 || number % 8 === 0

  return fits ? number : ''
}
