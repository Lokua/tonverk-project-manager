import { useEffect, useState } from 'react'

import type { AudioKind } from '../banks'
import { loadAudio, loadCardAudio } from '../bridge'
import { cardPath } from '../usage'
import { readSampleRate } from './waveFile'

// A source without a slot is any file on the card.
export type AudioSource = {
  kind: AudioKind
  path: string
  slot?: number
}

const sampleRate = 48_000

// Remount to load another source.
export default function useAudioBuffer(source?: AudioSource) {
  const [buffer, setBuffer] = useState<AudioBuffer>()
  const [error, setError] = useState('')
  const { kind, path, slot } = source ?? {}

  useEffect(
    function decodeSource() {
      if (!kind || !path) {
        return
      }

      const abort = new AbortController()

      async function decode(kind: AudioKind, path: string) {
        try {
          const bytes =
            slot === undefined
              ? await loadCardAudio(cardPath(path), abort.signal)
              : await loadAudio(kind, slot, abort.signal)

          if (abort.signal.aborted) {
            return
          }

          // A wavetable's length says how many waves it has, so keep it exact.
          const rate =
            (kind === 'wavetable' && readSampleRate(bytes)) || sampleRate
          const decoder = new OfflineAudioContext(1, 1, rate)
          const decoded = await decoder.decodeAudioData(bytes)

          if (!abort.signal.aborted) {
            setBuffer(decoded)
          }
        } catch (error) {
          if (!abort.signal.aborted) {
            setError(
              error instanceof Error ? error.message : `Could not load ${kind}`,
            )
          }
        }
      }

      void decode(kind, path)

      return () => {
        abort.abort()
      }
    },
    [kind, path, slot],
  )

  return {
    buffer,
    error,
  }
}
