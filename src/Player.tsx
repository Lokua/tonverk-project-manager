import styled from '@emotion/styled'
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type RefObject,
} from 'react'

import type { AudioKind } from './banks'
import Button from './Button'
import Checkbox from './Checkbox'
import IconButton from './IconButton'
import Icon from './Icon'
import { loadAudio, loadCardAudio } from './bridge'
import { fileName } from './cardFiles'
import {
  type Mode,
  pingPongBuffer,
  playbackFrame,
  seekFrame,
} from './preview/playback'
import { drawWaveform } from './preview/render'
import { cardPath, displayCardPath } from './usage'

const Panel = styled.section`
  display: grid;
  flex: none;
  grid-template-rows: 26px minmax(0, 1fr);
  gap: 6px;
  height: 104px;
  padding: 7px 10px 10px;
  background: var(--bg-controls);
  border-top: 1px solid var(--border-color);

  @media (max-height: 500px) {
    height: 80px;
  }

  > header {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;

    strong {
      min-width: 0;
      margin: 0 8px 0 6px;
      overflow: hidden;
      color: var(--strong-text);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    > label {
      margin-left: 8px;
    }

    > span {
      flex: 1;
      color: var(--quiet-text);
      white-space: nowrap;
    }
  }
`

const Waveform = styled.div`
  position: relative;
  display: grid;
  place-items: center;
  overflow: hidden;
  border: 1px solid var(--border-canvas);
  background: var(--bg-canvas);

  /* drawWaveform reads both colors. The canvas has no visible border. */
  > canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border-color: var(--separator-color);
    color: var(--text-color);
  }

  > span {
    position: relative;
  }

  > input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: crosshair;
    appearance: none;

    &::-webkit-slider-thumb {
      width: 1px;
      height: 1px;
      appearance: none;
    }
  }

  &:has(input:focus-visible) {
    outline: 1px solid var(--accent);
  }

  > i {
    position: absolute;
    inset: 0 auto 0 0;
    width: 1px;
    background: var(--cursor-color);
    pointer-events: none;
  }
`

// A source without a slot is any file on the card.
export type AudioSource = {
  kind: AudioKind
  path: string
  slot?: number
}

type Compare = {
  hear: 'current' | 'new'
  onHear: (choice: 'current' | 'new') => void
}

type Props = {
  source?: AudioSource
  missing: boolean
  // Change this to play the source from the start of its playhead.
  playRequest: number
  playOnSelect: boolean
  onChangePlayOnSelect: (enabled: boolean) => void
  compare?: Compare
}

type Playback = {
  source: AudioBufferSourceNode
  frame: number
  position: () => number
}

export default function Player(props: Props) {
  const [mode, setMode] = useState<Mode>('once')
  const audioRef = useRef<AudioContext>(null)
  const handledRequest = useRef(props.playRequest)
  const { kind, path, slot } = props.source ?? {}

  useEffect(function closeAudioOnUnmount() {
    return () => {
      void audioRef.current?.close()
      audioRef.current = null
    }
  }, [])

  return (
    <SamplePlayer
      key={JSON.stringify([kind, path, slot, props.missing])}
      {...props}
      mode={mode}
      audioRef={audioRef}
      handledRequest={handledRequest}
      onModeChange={setMode}
    />
  )
}

type PlayerProps = Props & {
  mode: Mode
  audioRef: RefObject<AudioContext | null>
  handledRequest: RefObject<number>
  onModeChange: (mode: Mode) => void
}

function SamplePlayer({
  source: sample,
  missing,
  playRequest,
  playOnSelect,
  onChangePlayOnSelect,
  compare,
  mode,
  audioRef,
  handledRequest,
  onModeChange,
}: PlayerProps) {
  const [buffer, setBuffer] = useState<AudioBuffer>()
  const [error, setError] = useState('')
  const [playing, setPlaying] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const cursorRef = useRef<HTMLElement>(null)
  const playbackRef = useRef<Playback>(null)

  const seekRef = useRef<HTMLInputElement>(null)
  const startRef = useRef(0)
  const pingPongRef = useRef<AudioBuffer>(null)
  const pendingPlay = useRef(false)
  const sampleKind = sample?.kind
  const samplePath = sample?.path
  const sampleSlot = sample?.slot

  const onAudition = useEffectEvent(() => {
    if (!sample || missing) {
      return
    }

    if (!buffer) {
      pendingPlay.current = true
      return
    }

    void play(startRef.current, mode)
  })

  const onPlayKey = useEffectEvent((key: string) => {
    if (playing && key === ' ') {
      onClickStop()
    } else {
      onAudition()
    }
  })

  useEffect(function listenForPlayback() {
    function onKeyDown(event: KeyboardEvent) {
      const isPlayKey = event.key === ' ' || event.key === 'Enter'
      const target = event.target
      const isFile =
        target instanceof HTMLElement && target.matches('[data-file]')
      const hasOwnAction =
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest('button, input, select, textarea, a, summary')) &&
        !(isFile && event.key === ' ')

      if (
        !isPlayKey ||
        hasOwnAction ||
        document.querySelector('dialog[open]') ||
        event.defaultPrevented ||
        event.isComposing ||
        event.metaKey ||
        event.altKey ||
        event.ctrlKey ||
        event.shiftKey
      ) {
        return
      }

      event.preventDefault()

      if (!event.repeat) {
        onPlayKey(event.key)
      }
    }

    window.addEventListener('keydown', onKeyDown)

    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  useEffect(
    function playOnRequest() {
      if (handledRequest.current !== playRequest) {
        handledRequest.current = playRequest
        onAudition()
      }
    },
    [handledRequest, playRequest],
  )

  useEffect(
    function playWhenReady() {
      if (buffer && pendingPlay.current) {
        pendingPlay.current = false
        onAudition()
      }
    },
    [buffer],
  )

  useEffect(
    function decodeSample() {
      if (!sampleKind || !samplePath || missing) {
        return
      }

      const abort = new AbortController()

      async function decode(kind: AudioKind, path: string) {
        try {
          const bytes =
            sampleSlot === undefined
              ? await loadCardAudio(cardPath(path), abort.signal)
              : await loadAudio(kind, sampleSlot, abort.signal)

          if (!abort.signal.aborted) {
            const decoder = new OfflineAudioContext(1, 1, 48_000)
            const decoded = await decoder.decodeAudioData(bytes)

            if (!abort.signal.aborted) {
              setBuffer(decoded)
            }
          }
        } catch (error) {
          if (!abort.signal.aborted) {
            setError(
              error instanceof Error ? error.message : 'Could not load sample',
            )
          }
        }
      }

      void decode(sampleKind, samplePath)

      return () => {
        abort.abort()
      }
    },
    [sampleKind, samplePath, sampleSlot, missing],
  )

  useEffect(
    function renderWaveform() {
      const canvas = canvasRef.current

      if (!buffer || !canvas) {
        return
      }

      const redraw = () => {
        drawWaveform(canvas, buffer)
      }

      const observer = new ResizeObserver(redraw)
      const theme = window.matchMedia('(prefers-color-scheme: dark)')
      observer.observe(canvas)
      theme.addEventListener('change', redraw)
      redraw()

      return () => {
        observer.disconnect()
        theme.removeEventListener('change', redraw)
      }
    },
    [buffer],
  )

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
    pendingPlay.current = false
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

  function onClickMode(next: Mode) {
    onModeChange(next)
    const playback = playbackRef.current

    if (playback) {
      void play(playback.position(), next)
    }
  }

  async function play(offset: number, nextMode: Mode) {
    if (!buffer) {
      return
    }

    stopSource()
    let playback: Playback | undefined

    try {
      setError('')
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
      setError('Could not play sample')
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
  const playLabel = playing ? 'Stop' : 'Play'

  return (
    <Panel aria-label="Player">
      <header>
        <IconButton
          type="button"
          aria-label={playLabel}
          title={`${playLabel} (Space)`}
          disabled={!buffer}
          onClick={() => {
            if (playing) {
              onClickStop()
            } else {
              void play(startRef.current, mode)
            }
          }}
        >
          <Icon name={playing ? 'stop' : 'play'} />
        </IconButton>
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
        <strong title={sample && displayCardPath(sample.path)}>
          {sample && fileName(sample.path)}
        </strong>
        <span>{buffer && `${buffer.duration.toFixed(2)} s`}</span>
        {compare && (
          <>
            <Button
              type="button"
              aria-pressed={compare.hear === 'current'}
              onClick={() => {
                compare.onHear('current')
              }}
            >
              Current
            </Button>
            <Button
              type="button"
              aria-pressed={compare.hear === 'new'}
              onClick={() => {
                compare.onHear('new')
              }}
            >
              New
            </Button>
          </>
        )}
        <Checkbox checked={playOnSelect} onChange={onChangePlayOnSelect}>
          Play on select
        </Checkbox>
      </header>
      <Waveform>
        {buffer && <canvas ref={canvasRef} role="img" aria-label="Waveform" />}
        {buffer && (
          <>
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
    </Panel>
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
