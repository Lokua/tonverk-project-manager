import { useEffect, useMemo, useRef, useState } from 'react'

import type { LoopMode } from '../project/preferences'
import Icon from '../shared/Icon'
import { IconButton } from '../shared/Button'
import PlayerFrame from './PlayerFrame'
import Waveform from './Waveform'
import WaveformCanvas from './WaveformCanvas'
import type { SoundPlayerProps } from './soundPlayerProps'
import {
  listChannels,
  pingPongBuffer,
  playbackFrame,
  seekFrame,
} from './preview/playback'
import useAudioBuffer from './preview/useAudioBuffer'
import useAudition from './preview/useAudition'

type Props = SoundPlayerProps & {
  mode: LoopMode
  onModeChange: (mode: LoopMode) => void
}

type Playback = {
  source: AudioBufferSourceNode
  frame: number
  position: () => number
}

export default function SamplePlayer({
  source: sample,
  missing,
  playRequest,
  handledRequest,
  audioRef,
  options,
  mode,
  onModeChange,
}: Props) {
  const { buffer, error: loadError } = useAudioBuffer(
    missing ? undefined : sample,
  )
  const [playError, setPlayError] = useState('')
  const [playing, setPlaying] = useState(false)
  const cursorRef = useRef<HTMLElement>(null)
  const playbackRef = useRef<Playback>(null)
  const seekRef = useRef<HTMLInputElement>(null)
  const startRef = useRef(0)
  const pingPongRef = useRef<AudioBuffer>(null)
  const channels = useMemo(() => (buffer ? listChannels(buffer) : []), [buffer])
  const error = loadError || playError

  useAudition({
    available: Boolean(sample) && !missing,
    ready: Boolean(buffer),
    playing,
    playRequest,
    handledRequest,
    onPlay: () => {
      void play(startRef.current, mode)
    },
    onStop: onClickStop,
  })

  useEffect(function stopOnUnmount() {
    return () => {
      const playback = playbackRef.current

      if (playback) {
        stopPlayback(playback)
        playbackRef.current = null
      }
    }
  }, [])

  function stopSource() {
    const playback = playbackRef.current

    if (playback) {
      stopPlayback(playback)
      playbackRef.current = null
    }

    setPlaying(false)
  }

  function showFrame(frame: number) {
    if (cursorRef.current && buffer) {
      const fraction = frame / Math.max(1, buffer.length - 1)
      cursorRef.current.style.left = `min(${fraction * 100}%, 100% - 1px)`
    }

    if (seekRef.current) {
      seekRef.current.value = String(frame)
    }
  }

  function onClickStop() {
    stopSource()
    startRef.current = 0
    showFrame(0)
  }

  function onSeek(frame: number) {
    startRef.current = frame
    showFrame(frame)

    if (playbackRef.current) {
      void play(frame, mode)
    }
  }

  function onClickMode(next: LoopMode) {
    onModeChange(next)
    const playback = playbackRef.current

    if (playback) {
      void play(playback.position(), next)
    }
  }

  async function play(offset: number, nextMode: LoopMode) {
    if (!buffer) {
      return
    }

    stopSource()
    let playback: Playback | undefined

    try {
      setPlayError('')
      const audio = (audioRef.current ??= new AudioContext())
      const source = audio.createBufferSource()
      source.buffer =
        nextMode === 'ping-pong'
          ? (pingPongRef.current ??= pingPongBuffer(buffer))
          : buffer
      source.loop = nextMode !== 'once'
      source.connect(audio.destination)
      const startedAt = audio.currentTime
      source.start(startedAt, offset / buffer.sampleRate)
      playback = {
        source,
        frame: 0,
        position: () => {
          const elapsed = Math.floor(
            (audio.currentTime - startedAt) * buffer.sampleRate,
          )

          return playbackFrame(nextMode, offset + elapsed, buffer.length)
        },
      }
      const currentPlayback = playback
      playbackRef.current = playback
      source.onended = () => {
        releasePlayback(currentPlayback)
        playbackRef.current = null
        setPlaying(false)
        showFrame(startRef.current)
      }
      setPlaying(true)

      function updateCursor() {
        showFrame(currentPlayback.position())
        currentPlayback.frame = requestAnimationFrame(updateCursor)
      }

      updateCursor()
      await audio.resume()
    } catch {
      if (playback && playbackRef.current !== playback) {
        return
      }

      onClickStop()
      setPlayError('Could not play sample')
    }
  }

  const status =
    error ||
    (missing
      ? 'File not found on the card'
      : sample
        ? 'Loading…'
        : 'Select a sample to preview')
  const showStatus = error || !buffer

  return (
    <PlayerFrame
      {...options}
      playing={playing}
      disabled={!buffer}
      endAction="stop"
      onClickPlay={() => {
        if (playing) {
          onClickStop()
        } else {
          void play(startRef.current, mode)
        }
      }}
      controls={
        <>
          <IconButton
            type="button"
            aria-label="Loop"
            title="Loop"
            aria-pressed={mode !== 'once'}
            onClick={() => {
              onClickMode(mode === 'once' ? 'loop' : 'once')
            }}
          >
            <Icon name="loop" />
          </IconButton>
          <IconButton
            type="button"
            aria-label="Ping-pong"
            title="Ping-pong loop"
            aria-pressed={mode === 'ping-pong'}
            onClick={() => {
              onClickMode(mode === 'ping-pong' ? 'loop' : 'ping-pong')
            }}
          >
            <Icon name="pingPong" />
          </IconButton>
          <span>{buffer && `${buffer.duration.toFixed(2)} s`}</span>
        </>
      }
    >
      <Waveform>
        {buffer && (
          <>
            <WaveformCanvas channels={channels} label="Waveform" />
            <input
              ref={seekRef}
              type="range"
              aria-label="Playhead in samples"
              min={0}
              max={buffer.length - 1}
              defaultValue={0}
              onChange={(event) => {
                onSeek(event.currentTarget.valueAsNumber)
              }}
              onPointerDown={(event) => {
                if (event.button !== 0) {
                  return
                }

                const bounds = event.currentTarget.getBoundingClientRect()
                const fraction = (event.clientX - bounds.left) / bounds.width
                onSeek(seekFrame(fraction, buffer.length))
                event.preventDefault()
              }}
            />
            <i ref={cursorRef} aria-hidden="true" />
          </>
        )}
        {showStatus && <span role={error ? 'alert' : 'status'}>{status}</span>}
      </Waveform>
    </PlayerFrame>
  )
}

function stopPlayback(playback: Playback) {
  playback.source.stop()
  releasePlayback(playback)
}

function releasePlayback({ source, frame }: Playback) {
  cancelAnimationFrame(frame)
  source.onended = null
  source.disconnect()
}
