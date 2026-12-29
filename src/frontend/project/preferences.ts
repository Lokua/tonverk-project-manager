// Settings that the host remembers between launches.
export type EditingMode = 'patterns' | 'pools'

export type LoopMode = 'once' | 'loop' | 'ping-pong'

export type Theme = 'system' | 'light' | 'dark'

export type Preferences = {
  editingMode: EditingMode
  loopMode: LoopMode
  // The MIDI note that wavetables play.
  note: number
  playOnSelect: boolean
  theme: Theme
}

export const defaultPreferences: Preferences = {
  editingMode: 'pools',
  loopMode: 'once',
  note: 36,
  playOnSelect: true,
  theme: 'system',
}
