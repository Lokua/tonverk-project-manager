import { applyEdits, assignSlot, exchangeSlots } from './edits'

export const hit = {
  pattern: 'A01',
  track: 'T1',
  machine: 'Single Player',
  subtrack: null,
}
export const other = {
  ...hit,
  pattern: 'B02',
}
export const pool = {
  slots: {
    1: '/mnt/sdcard/User/kick.wav',
    2: 'User/snare.wav',
    3: 'User/gone.wav',
  },
  internal: {
    7905: 'User/snare.wav',
  },
  missingSamples: [3],
  usage: {
    bySlot: {
      1: [hit],
      9: [other],
      7905: [hit],
    },
    limitations: [],
  },
}
export const assign = (edits, id, path) =>
  assignSlot(edits, pool, 'sample', id, path)
export const exchange = (edits, a, b) =>
  exchangeSlots(edits, pool, 'sample', a, b)

// What each pattern plays has to survive every move.
export function sounds(edits) {
  const { slots, internal, usage } = applyEdits(pool, edits)

  return Object.entries(usage.bySlot)
    .flatMap(([id, hits]) =>
      hits.map(
        ({ pattern }) =>
          `${pattern} ${id >= 1024 ? 'internal' : 'bank'} ${{ ...slots, ...internal }[id]}`,
      ),
    )
    .sort()
}

export const osc = (oscillator) => ({
  ...hit,
  track: 'T5',
  machine: 'Wavefinder',
  oscillator,
})
export const waves = {
  ...pool,
  wavetables: {
    1: 'User/saw.wav',
    2: 'User/sine.wav',
    3: 'User/saw.wav',
  },
  missingWavetables: [2],
  usage: {
    ...pool.usage,
    wavetables: {
      1: [osc(1), osc(2)],
    },
  },
}
