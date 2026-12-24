export const blank = {
  trigs: 0,
  machine: null,
}

export function pattern(name, tracks, rest) {
  return {
    name,
    bpm: 120,
    steps: 16,
    tracks: Array.from({ length: 16 }, (_, index) => tracks[index] ?? blank),
    sidechains: [],
    mixMayNameTracks: false,
    ...rest,
  }
}

export const kick = {
  trigs: 4,
  machine: 'Single Player',
}
export const pad = {
  trigs: 2,
  machine: 'Wavefinder',
}
export const saved = {
  patterns: {
    0: pattern('ONE', [kick, pad], {
      sidechains: [0],
    }),
    1: pattern('TWO', [pad]),
  },
  songs: [
    {
      song: 0,
      row: 0,
      pattern: 0,
    },
  ],
}
export const at = (pattern, track) => ({
  pattern,
  track,
})
export const names = ({ patterns }) =>
  Object.fromEntries(
    Object.entries(patterns).map(([id, { name }]) => [id, name]),
  )
