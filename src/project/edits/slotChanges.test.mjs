import { describe, expect, test } from 'bun:test'

import { applyEdits, assignSlot, noEdits, toProjectEdits } from './edits'
import { assign, exchange, pool, sounds, waves } from './fixtures.mjs'
import { listChanges, listNotes } from './slotChanges'
import { describeImpact, describeTag } from './slotEffects'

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

describe('wavetables', () => {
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
