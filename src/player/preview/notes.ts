const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

export function formatNote(note: number) {
  const octave = Math.floor(note / 12) - 1

  return `${names[note % 12]}${octave}`
}

export function noteFrequency(note: number) {
  return 440 * 2 ** ((note - 69) / 12)
}
