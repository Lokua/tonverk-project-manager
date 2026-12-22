import styled from '@emotion/styled'
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from 'react'

import type { AudioKind } from './banks'
import Button from './Button'
import { loadAudio } from './bridge'
import {
  type Mode,
  pingPongBuffer,
  playbackFrame,
  seekFrame,
} from './preview/playback'
import { drawWaveform } from './preview/render'

const Panel = styled.section`
  display: grid;
  flex: none;
  grid-template-rows: 24px minmax(0, 1fr);
  gap: 5px;
  min-width: 0;
  container-type: inline-size;
  height: 105px;
  padding: 7px;
  border: 1px solid var(--border-color);
  border-radius: 2px;
  background: var(--bg-controls);

  @media (max-height: 500px) {
    height: 76px;
  }

  > header {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  button {
    padding: 0 6px;
    white-space: nowrap;

    &[aria-pressed='true'] {
      background: var(--accent-selected);
      border-color: var(--accent);
    }
  }

  @container (max-width: 355px) {
    [data-duration] {
      display: none;
    }
  }

  header strong {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`

const Waveform = styled.div`
  position: relative;
  display: grid;
  place-items: center;
  overflow: hidden;
  border: 1px solid var(--border-canvas);
  background: var(--bg-canvas);

  > canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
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

type Props = {
  kind: AudioKind
  path: string | undefined
  slot: number | undefined
  action?: ReactNode
  pending?: boolean
}

type Playback = {
  source: AudioBufferSourceNode
  frame: number
  position: () => number
}

export default function Preview(props: Props) {
  const [mode, setMode] = useState<Mode>('once')

  return (
    <SamplePreview
      key={JSON.stringify([props.kind, props.path, props.slot])}
      {...props}
      mode={mode}
      onModeChange={setMode}
    />
  )
}

type PlayerProps = Props & {
  mode: Mode
  onModeChange: (mode: Mode) => void
}

function SamplePreview({
  kind,
  path,
  slot,
  action,
  pending,
  mode,
  onModeChange,
}: PlayerProps) {
  const [buffer, setBuffer] = useState<AudioBuffer>()
  const [error, setError] = useState('')
  const [playing, setPlaying] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const cursorRef = useRef<HTMLElement>(null)
  const audioRef = useRef<AudioContext>(null)
  const playbackRef = useRef<Playback>(null)

  const seekRef = useRef<HTMLInputElement>(null)
  const startRef = useRef(0)
  const pingPongRef = useRef<AudioBuffer>(null)
  const pendingPlay = useRef(false)
  const onAudition = useEffectEvent(() => {
    if (!buffer) {
      pendingPlay.current = true
      return
    }

    void play(startRef.current, mode)
  })

  useEffect(
    function listenForPlayback() {
      function onKeyDown(event: KeyboardEvent) {
        const isPlayKey = event.key === ' ' || event.key === 'Enter'
        const target = event.target
        const hasOwnAction =
          target instanceof HTMLElement &&
          (target.isContentEditable ||
            target.closest('button, input, select, textarea, a, summary'))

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

        if (!event.repeat && slot !== undefined) {
          onAudition()
        }
      }

      window.addEventListener('keydown', onKeyDown)

      return () => window.removeEventListener('keydown', onKeyDown)
    },
    [kind, slot],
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
      if (slot === undefined) {
        return
      }

      const abort = new AbortController()

      async function decode(sampleSlot: number) {
        try {
          const bytes = await loadAudio(kind, sampleSlot, abort.signal)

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

      void decode(slot)

      return () => {
        abort.abort()
      }
    },
    [kind, slot],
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

  useEffect(function releaseAudioOnUnmount() {
    return () => {
      const playback = playbackRef.current

      if (playback) {
        stopPlayback(playback)
        playbackRef.current = null
      }

      if (audioRef.current) {
        void audioRef.current.close()
        audioRef.current = null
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

  const name = path?.split('/').at(-1)
  const status =
    error ||
    (slot === undefined ? `Select a ${kind} to preview` : `Loading ${kind}…`)
  const showStatus = error || !buffer

  return (
    <Panel
      aria-label={kind === 'wavetable' ? 'Wavetable preview' : 'Sample preview'}
    >
      <header>
        <strong
          title={pending ? `Pending replacement. Preview plays ${name}.` : name}
        >
          {pending && 'Saved: '}
          {name ??
            (kind === 'wavetable' ? 'Wavetable Preview' : 'Sample Preview')}
        </strong>
        {buffer && <span data-duration>{buffer.duration.toFixed(2)} s</span>}
        {action}
        <Button
          type="button"
          disabled={!buffer || playing}
          onClick={() => void play(startRef.current, mode)}
        >
          Play
        </Button>
        <Button type="button" disabled={!buffer} onClick={onClickStop}>
          Stop
        </Button>
        <Button
          type="button"
          aria-pressed={mode !== 'once'}
          onClick={() => onClickMode(mode === 'once' ? 'loop' : 'once')}
        >
          Loop
        </Button>
        <Button
          type="button"
          aria-pressed={mode === 'ping-pong'}
          onClick={() =>
            onClickMode(mode === 'ping-pong' ? 'loop' : 'ping-pong')
          }
        >
          Ping-pong
        </Button>
      </header>
      <Waveform>
        {buffer && (
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={
              kind === 'wavetable' ? 'Wavetable waveform' : 'Sample waveform'
            }
          />
        )}
        {buffer && (
          <>
            <input
              ref={seekRef}
              type="range"
              aria-label="Playhead in samples"
              min={0}
              max={buffer.length - 1}
              defaultValue={0}
              onChange={(event) => onSeek(event.currentTarget.valueAsNumber)}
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
