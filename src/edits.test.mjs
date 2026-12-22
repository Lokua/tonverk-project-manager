import { expect, test } from 'bun:test'

import { applyChanges, describeImpact, replaceSlot } from './edits'
import { poolRows } from './poolRows'

const hit = {
  pattern: 'A01',
  track: 'T1',
  machine: 'Single Player',
  subtrack: null,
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
      7905: [hit],
    },
    limitations: [],
  },
}

test('replacing a slot twice keeps the saved file as the starting point', () => {
  const first = replaceSlot([], pool, 1, 'User/a.wav')
  const second = replaceSlot(first, pool, 1, 'User/b.wav')

  expect(second).toEqual([
    {
      id: 1,
      before: '/mnt/sdcard/User/kick.wav',
      after: 'User/b.wav',
    },
  ])
})

test('choosing the saved file again removes the change', () => {
  const changes = replaceSlot([], pool, 1, 'User/a.wav')

  expect(replaceSlot(changes, pool, 1, 'User/kick.wav')).toEqual([])
})

test('choosing the assigned file or an empty slot changes nothing', () => {
  const changes = replaceSlot([], pool, 1, 'User/a.wav')

  expect(replaceSlot(changes, pool, 1, 'User/a.wav')).toBe(changes)
  expect(replaceSlot(changes, pool, 9, 'User/a.wav')).toBe(changes)
})

test('unsaved replacements appear in the pool and are no longer missing', () => {
  const edited = applyChanges(pool, replaceSlot([], pool, 3, 'User/snare.wav'))
  const rows = poolRows(edited, 'sample', [2, 3])

  expect(edited.slots[3]).toBe('User/snare.wav')
  expect(rows.status[3]).toBe('Used indirectly')
  expect(rows.Missing).toEqual([])
  expect(pool.slots[3]).toBe('User/gone.wav')
})

test('impact separates direct use from use through internal IDs', () => {
  expect(describeImpact(pool, 1)).toBe('Changes 1 track in A01.')
  expect(describeImpact(pool, 2)).toContain('through internal IDs')
  expect(describeImpact(pool, 3)).toBe('No patterns use this slot.')
})
