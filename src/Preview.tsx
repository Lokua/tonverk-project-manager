import styled from '@emotion/styled'
import { useEffect, useEffectEvent, useRef, useState } from 'react'

import type { AudioKind } from './banks'
import Button from './Button'
import { loadAudio } from './bridge'
import { drawWaveform } from './preview/render'

const Panel = styled.section`
  display: grid;
  flex: none;
  grid-template-rows: 24px minmax(0, 1fr);
  gap: 5px;
  min-width: 320px;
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
}

type Playback = {
  source: AudioBufferSourceNode
  frame: number
}

export default function Preview(props: Props) {
  return (
    <SamplePreview
      key={JSON.stringify([props.kind, props.path, props.slot])}
      {...props}
    />
  )
}

function SamplePreview({ kind, path, slot }: Props) {
  const [buffer, setBuffer] = useState<AudioBuffer>()
  const [error, setError] = useState('')
  const [playing, setPlaying] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const cursorRef = useRef<HTMLElement>(null)
  const audioRef = useRef<AudioContext>(null)
  const playbackRef = useRef<Playback>(null)

  const pendingPlay = useRef(false)
  const onAudition = useEffectEvent(() => {
    if (!buffer) {
      pendingPlay.current = true
      return
    }

    if (playbackRef.current) {
      onClickStop()
    }

    void onClickPlay()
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

  function onClickStop() {
    const playback = playbackRef.current

    if (playback) {
      stopPlayback(playback)
      playbackRef.current = null
    }

    setPlaying(false)
  }

  async function onClickPlay() {
    if (!buffer || playbackRef.current) {
      return
    }

    let playback: Playback | undefined

    try {
      setError('')
      const audio = (audioRef.current ??= new AudioContext())
      const source = audio.createBufferSource()
      source.buffer = buffer
      source.connect(audio.destination)
      const startedAt = audio.currentTime
      source.start(startedAt)
      playback = {
        source,
        frame: 0,
      }
      const currentPlayback = playback
      playbackRef.current = playback
      source.onended = () => {
        releasePlayback(currentPlayback)
        playbackRef.current = null
        setPlaying(false)
      }
      setPlaying(true)
      const duration = buffer.duration

      function updateCursor() {
        const position = (audio.currentTime - startedAt) / duration

        if (cursorRef.current) {
          cursorRef.current.style.left = `${Math.min(position, 1) * 100}%`
        }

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
        <strong title={name}>
          {name ??
            (kind === 'wavetable' ? 'Wavetable Preview' : 'Sample Preview')}
        </strong>
        {buffer && <span>{buffer.duration.toFixed(2)} s</span>}
        <Button
          type="button"
          disabled={!buffer || playing}
          onClick={onClickPlay}
        >
          Play
        </Button>
        <Button type="button" disabled={!playing} onClick={onClickStop}>
          Stop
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
        {playing && <i ref={cursorRef} aria-hidden="true" />}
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
