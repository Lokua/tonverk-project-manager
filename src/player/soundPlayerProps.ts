import type { RefObject } from 'react'

import type { PlayerOptions } from './PlayerFrame'
import type { AudioSource } from './preview/useAudioBuffer'

export type SoundPlayerProps = {
  source?: AudioSource
  missing: boolean
  // Change this to play the source from its playhead.
  playRequest: number
  audioRef: RefObject<AudioContext | null>
  handledRequest: RefObject<number>
  options: PlayerOptions
}
