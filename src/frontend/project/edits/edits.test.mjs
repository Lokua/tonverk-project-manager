import { describe, expect, test } from 'bun:test'

import { poolRows } from '../../pools/poolRows'
import { applyEdits, exchangeSlots, noEdits, toProjectEdits } from './edits'
import { assign, exchange, osc, pool, sounds, waves } from './fixtures.mjs'
import { listChanges } from './slotChanges'
import { describeTag } from './slotEffects'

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

describe('wavetables', () => {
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
})
