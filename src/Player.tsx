import { useEffect, useRef, useState, type RefObject } from 'react'

import type { AudioKind } from './banks'
import type { Compare, PlayerOptions } from './PlayerFrame'
import SamplePlayer from './SamplePlayer'
import WavetablePlayer from './WavetablePlayer'
import type { Preferences } from './preferences'
import type { AudioSource } from './preview/useAudioBuffer'

type Props = {
  kind: AudioKind
  source?: AudioSource
  missing: boolean
  // Change this to play the source from its playhead.
  playRequest: number
  preferences: Preferences
  compare?: Compare
  onChangePreferences: (changes: Partial<Preferences>) => void
}

export type SoundPlayerProps = Pick<
  Props,
  'source' | 'missing' | 'playRequest'
> & {
  audioRef: RefObject<AudioContext | null>
  handledRequest: RefObject<number>
  options: PlayerOptions
}

export default function Player({
  kind,
  source,
  missing,
  playRequest,
  preferences,
  compare,
  onChangePreferences,
}: Props) {
  // Tables share this spot, so each one opens at the same relative wave.
  const [spot, setSpot] = useState(0)
  const audioRef = useRef<AudioContext>(null)
  const handledRequest = useRef(playRequest)
  const { loopMode, note, playOnSelect } = preferences
  const key = JSON.stringify([kind, source?.path, source?.slot, missing])
  const shared: SoundPlayerProps = {
    source,
    missing,
    playRequest,
    audioRef,
    handledRequest,
    options: {
      compare,
      playOnSelect,
      onChangePlayOnSelect: (playOnSelect) => {
        onChangePreferences({
          playOnSelect,
        })
      },
    },
  }

  useEffect(function closeAudioOnUnmount() {
    return () => {
      void audioRef.current?.close()
      audioRef.current = null
    }
  }, [])

  if (kind === 'wavetable') {
    return (
      <WavetablePlayer
        key={key}
        {...shared}
        spot={spot}
        note={note}
        onSpotChange={setSpot}
        onNoteChange={(note) => {
          onChangePreferences({
            note,
          })
        }}
      />
    )
  }

  return (
    <SamplePlayer
      key={key}
      {...shared}
      mode={loopMode}
      onModeChange={(loopMode) => {
        onChangePreferences({
          loopMode,
        })
      }}
    />
  )
}
