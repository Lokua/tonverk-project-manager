import { expect, test } from 'bun:test'

import { listPatternChanges } from '../edits'
import { at, blank, kick, names, pad, saved } from './fixtures.mjs'
import { describePatternEffects } from './patternEffects'
import {
  addPatternEdit,
  applyPatternEdits,
  isBpmDraft,
  parseBpm,
  parseName,
} from './patternEdits'

test('a later edit sees the result of an earlier one', () => {
  const state = applyPatternEdits(saved, [
    {
      type: 'move',
      from: 0,
      to: 5,
    },
    {
      type: 'copy',
      from: 5,
      to: 1,
    },
  ])

  expect(names(state)).toEqual({
    1: 'ONE',
    5: 'ONE',
  })
  expect(state.songs[0].pattern).toBe(5)
})

test('tracks swap within a pattern and the sidechain follows', () => {
  const { patterns } = applyPatternEdits(saved, [
    {
      type: 'moveTrack',
      from: at(0, 0),
      to: at(0, 1),
    },
  ])

  expect(patterns[0].tracks.slice(0, 2)).toEqual([pad, kick])
  expect(patterns[0].sidechains).toEqual([1])
})

test('a track replaces the one in another pattern', () => {
  const edit = {
    type: 'moveTrack',
    from: at(0, 0),
    to: at(1, 0),
  }
  const { patterns } = applyPatternEdits(saved, [edit])

  expect(patterns[0].tracks[0]).toEqual(blank)
  expect(patterns[1].tracks[0]).toEqual(kick)
  expect(describePatternEffects(saved, edit).join(' ')).toContain(
    'A02 T1 (Wavefinder, 2 trigs) is replaced.',
  )
  expect(describePatternEffects(saved, edit).join(' ')).toContain(
    'will hear nothing',
  )
})

test('clearing keeps what was not chosen', () => {
  const clear = (track, what) =>
    applyPatternEdits(saved, [
      {
        type: 'clear',
        pattern: 0,
        track,
        what,
      },
    ]).patterns[0]

  expect(clear(null, 'all')).toBeUndefined()
  expect(clear(0, 'all').tracks.slice(0, 2)).toEqual([blank, pad])
  expect(clear(null, 'sequence').tracks[0]).toEqual({
    trigs: 0,
    machine: 'Single Player',
  })
  expect(clear(null, 'sound').tracks[0]).toEqual({
    trigs: 4,
    machine: null,
  })
})

test('moving straight back cancels the move', () => {
  const move = {
    type: 'move',
    from: 0,
    to: 1,
  }
  const back = {
    type: 'move',
    from: 1,
    to: 0,
  }

  expect(addPatternEdit(saved, [move], back)).toEqual([])
  expect(addPatternEdit(saved, [back], back)).toHaveLength(2)
})

test('renaming again replaces the last name, and the old name removes it', () => {
  const rename = (name) => ({
    type: 'rename',
    pattern: 0,
    name,
  })
  const first = addPatternEdit(saved, [], rename('KICKS'))
  const second = addPatternEdit(saved, first, rename('DRUMS'))

  expect(second).toEqual([rename('DRUMS')])
  expect(names(applyPatternEdits(saved, second))[0]).toBe('DRUMS')
  expect(listPatternChanges(saved, second)[0].text).toBe(
    'Renamed from ONE to DRUMS.',
  )
  expect(addPatternEdit(saved, second, rename('ONE'))).toEqual([])
})

test('names and tempos stay within what Tonverk can show', () => {
  expect(parseName('  Café №1  ')).toBe('Caf 1')
  expect(parseName('A name that is too long')).toHaveLength(16)
  expect(parseBpm('134.56')).toBe(134.6)
  expect(parseBpm('29')).toBeUndefined()
  expect(parseBpm('fast')).toBeUndefined()
  expect(parseBpm('')).toBeUndefined()
})

test('the tempo field takes only digits and one decimal', () => {
  const accepted = ['', '1', '134', '134.', '134.5', '134,5']
  const ignored = ['a', '13b', '1e2', '-1', ' 134', '1.2.3', '134.55', '1345']

  expect(accepted.filter(isBpmDraft)).toEqual(accepted)
  expect(ignored.filter(isBpmDraft)).toEqual([])
})
