import type { Mode } from './preview/playback'

// Player settings that the host remembers between launches.
export type Preferences = {
  loopMode: Mode
  // The MIDI note that wavetables play.
  note: number
  playOnSelect: boolean
}

export const defaultPreferences: Preferences = {
  loopMode: 'once',
  note: 36,
  playOnSelect: true,
}
