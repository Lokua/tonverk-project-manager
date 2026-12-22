import { describe, expect, test } from 'bun:test'

import {
  applyEdits,
  assignSlot,
  getClearDisabledReason,
  describeExchange,
  describeImpact,
  describeTag,
  exchangeSlots,
  listChanges,
  listNotes,
  noEdits,
  toProjectEdits,
} from './edits'
import { poolRows } from './poolRows'

const hit = {
  pattern: 'A01',
  track: 'T1',
  machine: 'Single Player',
  subtrack: null,
}
const other = {
  ...hit,
  pattern: 'B02',
}
const pool = {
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
const assign = (edits, id, path) => assignSlot(edits, pool, 'sample', id, path)
const exchange = (edits, a, b) => exchangeSlots(edits, pool, 'sample', a, b)

// What each pattern plays has to survive every move.
function sounds(edits) {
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

test('replacing a slot twice keeps the saved file as the starting point', () => {
  const edits = assign(assign(noEdits, 1, 'User/a.wav'), 1, 'User/b.wav')

  expect(toProjectEdits(pool, edits).samples).toEqual({
    assignments: [
      {
        id: 1,
        before: '/mnt/sdcard/User/kick.wav',
        after: 'User/b.wav',
      },
    ],
    moves: [],
  })
})

test('choosing the saved file again removes the change', () => {
  const edits = assign(noEdits, 1, 'User/a.wav')

  expect(assign(edits, 1, 'User/kick.wav')).toEqual(noEdits)
})

test('edits that change nothing return the same object', () => {
  const edits = assign(noEdits, 1, 'User/a.wav')

  expect(assign(edits, 1, 'User/a.wav')).toBe(edits)
  expect(assign(edits, 9, null)).toBe(edits)
  expect(assign(edits, 0, 'User/a.wav')).toBe(edits)
  expect(exchange(edits, 1, 1)).toBe(edits)
  expect(exchange(edits, 1, 0)).toBe(edits)
})

test('unsaved replacements appear in the pool and are no longer missing', () => {
  const edited = applyEdits(pool, assign(noEdits, 3, 'User/snare.wav'))
  const rows = poolRows(edited, 'sample', [2, 3])

  expect(edited.slots[3]).toBe('User/snare.wav')
  expect(rows.status[3]).toBe('Used indirectly')
  expect(rows.Missing).toEqual([])
  expect(pool.slots[3]).toBe('User/gone.wav')
})

test('adding to an empty slot can be taken back', () => {
  const edits = assign(noEdits, 9, 'User/a.wav')

  expect(describeTag(pool, edits, 'sample', 9)).toBe('added')
  expect(describeImpact(pool, edits, 'sample', 9)).toBe(
    '1 track in B02 already points here and will start playing it.',
  )
  expect(toProjectEdits(pool, edits).samples.assignments).toEqual([
    {
      id: 9,
      before: null,
      after: 'User/a.wav',
    },
  ])
  expect(listNotes(pool, edits, 'sample', 9)[0].revert(edits)).toEqual(noEdits)
})

test('clearing empties only the bank slot', () => {
  const edits = assign(noEdits, 2, null)
  const edited = applyEdits(pool, edits)

  expect(edited.slots[2]).toBeUndefined()
  expect(edited.internal).toEqual(pool.internal)
  expect(edited.usage.bySlot).toEqual(pool.usage.bySlot)
  expect(describeTag(pool, edits, 'sample', 2)).toBe('cleared')
  expect(toProjectEdits(pool, edits).samples).toEqual({
    assignments: [
      {
        id: 2,
        before: 'User/snare.wav',
        after: null,
      },
    ],
    moves: [],
  })
  expect(listChanges(pool, edits)[0].revert(edits)).toEqual(noEdits)
})

test('only slots that no pattern plays directly can be cleared', () => {
  const partial = {
    ...pool,
    usage: {
      ...pool.usage,
      limitations: ['Some locks could not be decoded.'],
    },
  }

  expect(getClearDisabledReason(pool, 'sample', 1)).toContain(
    '1 track in A01 plays',
  )
  expect(getClearDisabledReason(pool, 'sample', 2)).toBeUndefined()
  expect(getClearDisabledReason(pool, 'sample', 3)).toBeUndefined()
  expect(getClearDisabledReason(partial, 'sample', 3)).toContain('incomplete')
})

test('patterns follow their samples through swaps and moves', () => {
  const swapped = exchange(noEdits, 1, 3)
  const moved = exchange(swapped, 3, 9)
  const edited = applyEdits(pool, moved)

  expect(sounds(moved)).toEqual(sounds(noEdits))
  expect(edited.slots).toEqual({
    1: 'User/gone.wav',
    2: 'User/snare.wav',
    9: '/mnt/sdcard/User/kick.wav',
  })
  expect(edited.missingSamples).toEqual([1])
  expect(describeTag(pool, moved, 'sample', 9)).toBe('from A1')
  expect(toProjectEdits(pool, moved).samples.moves).toEqual([
    [3, 1],
    [9, 3],
    [1, 9],
  ])
})

test('a swap is one change, and reverting it restores both slots', () => {
  const edits = exchange(noEdits, 1, 2)
  const changes = listChanges(pool, edits)

  expect(changes).toHaveLength(1)
  expect(changes[0].type).toBe('swap')
  expect(changes[0].impact).toBe(
    '1 track in A01 follows. Nothing sounds different.',
  )
  expect(changes[0].revert(edits)).toEqual(noEdits)
  expect(listNotes(pool, edits, 'sample', 2)[0].text).toBe('Swapped with A1')
})

test('reverting every change returns to the saved project', () => {
  const steps = [
    (edits) => exchange(edits, 1, 9),
    (edits) => assign(edits, 2, null),
    (edits) => exchange(edits, 9, 2),
    (edits) => assign(edits, 20, 'User/a.wav'),
    (edits) => exchange(edits, 20, 21),
    (edits) => exchange(edits, 3, 21),
    (edits) => assign(edits, 2, 'User/b.wav'),
  ]
  let edits = steps.reduce((edits, step) => step(edits), noEdits)
  const total = listChanges(pool, edits).length

  for (let index = 0; index < total + 3; index++) {
    edits = listChanges(pool, edits)[0]?.revert(edits) ?? edits
  }

  expect(applyEdits(pool, edits).slots).toEqual(pool.slots)
  expect(sounds(edits)).toEqual(sounds(noEdits))
  expect(listChanges(pool, edits)).toEqual([])
})

test('moving an added sample still counts as one added sample', () => {
  const edits = exchange(assign(noEdits, 20, 'User/a.wav'), 20, 21)

  expect(listChanges(pool, edits)).toHaveLength(1)
  expect(listChanges(pool, edits)[0]).toMatchObject({
    type: 'add',
    slot: 21,
  })
  expect(listChanges(pool, edits)[0].revert(edits)).toEqual(noEdits)
})

test('a move preview says which tracks follow and which stay silent', () => {
  expect(describeExchange(pool, 'sample', 1, 9)).toEqual({
    legs: [
      {
        name: 'kick.wav',
        route: 'A1 → A9',
      },
    ],
    effects: [
      '1 track in A01 follows it to A9.',
      '1 track in B02 points to empty A9 and will stay silent.',
    ],
  })
})

test('impact separates direct use from use through internal IDs', () => {
  expect(describeImpact(pool, noEdits, 'sample', 1)).toBe(
    'Changes 1 track in A01.',
  )
  expect(describeImpact(pool, noEdits, 'sample', 2)).toContain(
    'through internal IDs',
  )
  expect(describeImpact(pool, noEdits, 'sample', 3)).toBe(
    'No patterns use this slot.',
  )
})

describe('wavetables', () => {
  const osc = (oscillator) => ({
    ...hit,
    track: 'T5',
    machine: 'Wavefinder',
    oscillator,
  })
  const waves = {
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

  test('move without touching the sample slot with the same number', () => {
    const edits = exchangeSlots(noEdits, waves, 'wavetable', 1, 2)
    const edited = applyEdits(waves, edits)

    expect(edited.wavetables[2]).toBe('User/saw.wav')
    expect(edited.missingWavetables).toEqual([1])
    expect(edited.usage.wavetables).toEqual({
      2: [osc(1), osc(2)],
    })
    expect(edited.slots).toBe(waves.slots)
    expect(edited.usage.bySlot).toBe(waves.usage.bySlot)
    expect(describeTag(waves, edits, 'wavetable', 2)).toBe('from WT 1')
    expect(toProjectEdits(waves, edits)).toMatchObject({
      samples: {
        assignments: [],
        moves: [],
      },
      wavetables: {
        moves: [
          [2, 1],
          [1, 2],
        ],
      },
    })
  })

  test('count a track once when both oscillators use a slot', () => {
    expect(getClearDisabledReason(waves, 'wavetable', 1)).toContain(
      '1 track in A01',
    )
    expect(getClearDisabledReason(waves, 'wavetable', 3)).toBeUndefined()
    expect(describeImpact(waves, noEdits, 'wavetable', 3)).toContain(
      'through other wavetable slots',
    )
  })

  test('are listed and reverted apart from sample edits', () => {
    const added = assignSlot(noEdits, waves, 'sample', 2, null)
    const edits = assignSlot(added, waves, 'wavetable', 2, 'User/new.wav')
    const changes = listChanges(waves, edits)

    expect(changes.map(({ kind, type }) => [kind, type])).toEqual([
      ['sample', 'clear'],
      ['wavetable', 'replace'],
    ])
    expect(changes[1].revert(edits)).toEqual(added)
  })
})
