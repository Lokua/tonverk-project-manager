import { describe, expect, test } from 'bun:test'

import { noEdits } from './edits'
import { pool, waves } from './fixtures.mjs'
import {
  describeExchange,
  describeImpact,
  getClearDisabledReason,
} from './slotEffects'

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
  test('count a track once when both oscillators use a slot', () => {
    expect(getClearDisabledReason(waves, 'wavetable', 1)).toContain(
      '1 track in A01',
    )
    expect(getClearDisabledReason(waves, 'wavetable', 3)).toBeUndefined()
    expect(describeImpact(waves, noEdits, 'wavetable', 3)).toContain(
      'through other wavetable slots',
    )
  })
})
