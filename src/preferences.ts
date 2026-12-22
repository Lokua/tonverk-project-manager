import type { Mode } from './preview/playback'

// Settings that the host remembers between launches.
export type EditingMode = 'patterns' | 'samples'

export type Preferences = {
  editingMode: EditingMode
  loopMode: Mode
  // The MIDI note that wavetables play.
  note: number
  playOnSelect: boolean
}

export const defaultPreferences: Preferences = {
  editingMode: 'samples',
  loopMode: 'once',
  note: 36,
  playOnSelect: true,
}
