import { expect, test } from 'bun:test'

import { saved } from '../patterns/fixtures.mjs'
import { listPatternChanges } from './patternChanges'

test('an edit can be reverted only while nothing builds on it', () => {
  const edits = [
    {
      type: 'copy',
      from: 0,
      to: 5,
    },
    {
      type: 'clear',
      pattern: 1,
      track: null,
      what: 'all',
    },
    {
      type: 'clear',
      pattern: 5,
      track: 0,
      what: 'sequence',
    },
  ]
  const changes = listPatternChanges(saved, edits)

  expect(changes.map(({ slot, text }) => `${slot} ${text}`)).toEqual([
    'A01 Copied to A06.',
    'A02 Pattern cleared.',
    'A06 T1 sequence cleared.',
  ])
  expect(changes[0].revert).toBeUndefined()
  expect(
    changes[1].revert({
      patterns: edits,
    }).patterns,
  ).toEqual([edits[0], edits[2]])
})
