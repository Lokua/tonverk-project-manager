import styled from '@emotion/styled'
import { useEffect, useMemo, useRef, useState } from 'react'

import PlayerFrame from '../PlayerFrame'
import Waveform from '../Waveform'
import type { SoundPlayerProps } from '../soundPlayerProps'
import { formatNote, noteFrequency } from '../preview/notes'
import { type Oscillator, startOscillator } from '../preview/oscillator'
import { listChannels } from '../preview/playback'
import useAudioBuffer from '../preview/useAudioBuffer'
import useAudition from '../preview/useAudition'
import {
  createWavetable,
  getWaveSize,
  interpolateWave,
  positionToSpot,
  spotToPosition,
} from '../preview/wavetable'
import TableView from './TableView'
import WaveView from './WaveView'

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
