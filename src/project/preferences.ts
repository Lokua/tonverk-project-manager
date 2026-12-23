// Settings that the host remembers between launches.
export type EditingMode = 'patterns' | 'samples'

export type LoopMode = 'once' | 'loop' | 'ping-pong'

export type Preferences = {
  editingMode: EditingMode
  loopMode: LoopMode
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
