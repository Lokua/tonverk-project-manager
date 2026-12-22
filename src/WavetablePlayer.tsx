import styled from '@emotion/styled'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'

import PlayerFrame from './PlayerFrame'
import Waveform from './Waveform'
import WaveformCanvas from './WaveformCanvas'
import type { SoundPlayerProps } from './Player'
import { formatNote, noteFrequency } from './preview/notes'
import { type Oscillator, startOscillator } from './preview/oscillator'
import { listChannels } from './preview/playback'
import useAudioBuffer from './preview/useAudioBuffer'
import useAudition from './preview/useAudition'
import {
  type Wavetable,
  createWavetable,
  getWaveSize,
  interpolateWave,
  positionToSpot,
  spotToPosition,
} from './preview/wavetable'

const lowestNote = 24
const highestNote = 72

const Note = styled.label`
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
  color: var(--quiet-text);

  > input {
    width: 200px;
    height: 4px;
    margin: 0;
    background: var(--border-color);
    appearance: none;

    &::-webkit-slider-thumb {
      width: 12px;
      height: 12px;
      background: var(--text-color);
      border-radius: 50%;
      appearance: none;
    }

    @media (max-width: 760px) {
      width: 100px;
    }
  }

  > span {
    width: 22px;
  }
`

// The whole table on the left, and the wave being heard on the right.
const Display = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 1fr);
  gap: 12px;
  min-height: 0;
`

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

type Props = SoundPlayerProps & {
  spot: number
  note: number
  onSpotChange: (spot: number) => void
  onNoteChange: (note: number) => void
}

export default function WavetablePlayer({
  source,
  missing,
  playRequest,
  handledRequest,
  audioRef,
  options,
  spot,
  note,
  onSpotChange,
  onNoteChange,
}: Props) {
  const { buffer, error: loadError } = useAudioBuffer(
    missing ? undefined : source,
  )
  const [playing, setPlaying] = useState(false)
  const [playError, setPlayError] = useState('')
  const oscillatorRef = useRef<Oscillator>(null)
  const waveSize = getWaveSize(source?.path ?? '')
  const table = useMemo(
    () => buffer && createWavetable(listChannels(buffer), waveSize),
    [buffer, waveSize],
  )
  const position = table ? spotToPosition(spot, table.count) : 0
  const wave = useMemo(
    () => table && interpolateWave(table, position),
    [table, position],
  )

  useAudition({
    available: Boolean(source) && !missing,
    ready: Boolean(table),
    playing,
    playRequest,
    handledRequest,
    onPlay: () => {
      void play()
    },
    onStop: pause,
  })

  useEffect(
    function followPlayhead() {
      if (wave) {
        oscillatorRef.current?.setWave(wave)
      }
    },
    [wave],
  )

  useEffect(
    function followNote() {
      oscillatorRef.current?.setFrequency(noteFrequency(note))
    },
    [note],
  )

  useEffect(function stopOnUnmount() {
    return () => {
      oscillatorRef.current?.stop()
      oscillatorRef.current = null
    }
  }, [])

  async function play() {
    if (!wave || oscillatorRef.current) {
      return
    }

    try {
      setPlayError('')
      const audio = (audioRef.current ??= new AudioContext())
      oscillatorRef.current = startOscillator(audio, wave, noteFrequency(note))
      setPlaying(true)
      await audio.resume()
    } catch {
      pause()
      setPlayError('Could not play wavetable')
    }
  }

  function pause() {
    oscillatorRef.current?.stop()
    oscillatorRef.current = null
    setPlaying(false)
  }

  const tooShort =
    buffer && !table ? `Shorter than one wave of ${waveSize} samples` : ''
  const error = loadError || playError || tooShort
  const status =
    error ||
    (missing
      ? 'File not found on the card'
      : source
        ? 'Loading…'
        : 'Select a wavetable to preview')

  return (
    <PlayerFrame
      {...options}
      playing={playing}
      disabled={!table}
      endAction="pause"
      onClickPlay={() => {
        if (playing) {
          pause()
        } else {
          void play()
        }
      }}
      controls={
        <>
          <Note title="Preview note">
            <input
              type="range"
              aria-label="Preview note"
              aria-valuetext={formatNote(note)}
              min={lowestNote}
              max={highestNote}
              value={note}
              onChange={(event) => {
                onNoteChange(event.currentTarget.valueAsNumber)
              }}
            />
            <span>{formatNote(note)}</span>
          </Note>
          <span />
        </>
      }
    >
      {table && wave && !error ? (
        <Display>
          <TableView
            table={table}
            position={position}
            onMove={(next) => {
              onSpotChange(positionToSpot(next, table.count))
            }}
          />
          <WaveView wave={wave} />
        </Display>
      ) : (
        <Waveform>
          <span role={error ? 'alert' : 'status'}>{status}</span>
        </Waveform>
      )}
    </PlayerFrame>
  )
}

function WaveView({ wave }: { wave: Float32Array }) {
  const channels = useMemo(() => [wave], [wave])

  return (
    <Waveform>
      <WaveformCanvas channels={channels} label="Wave at the playhead" />
    </Waveform>
  )
}

type TableViewProps = {
  table: Wavetable
  position: number
  onMove: (position: number) => void
}

function TableView({ table, position, onMove }: TableViewProps) {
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
