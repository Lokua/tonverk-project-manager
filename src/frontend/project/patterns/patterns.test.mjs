import { expect, test } from 'bun:test'

import { at, saved } from './fixtures.mjs'
import { applyPatternEdits } from './patternEdits'
import { addTrackFiles } from './patterns'

test('the files a track uses follow it to another pattern', () => {
  const hit = {
    pattern: 'A01 ONE',
    track: 'T1',
    machine: 'Subtracks',
    subtrack: '2',
  }
  const pool = {
    slots: {
      1: 'User/kick.wav',
    },
    internal: {
      7905: 'User/hat.wav',
    },
    wavetables: {},
    usage: {
      bySlot: {
        1: [
          {
            ...hit,
            subtrack: null,
          },
        ],
        7905: [hit],
      },
      wavetables: {},
    },
  }
  const { patterns } = applyPatternEdits(addTrackFiles(saved, pool), [
    {
      type: 'moveTrack',
      from: at(0, 0),
      to: at(1, 0),
    },
  ])
  const files = patterns[1].tracks[0].files

  expect(files.map(({ label, path }) => `${label} ${path}`)).toEqual([
    'A1 User/kick.wav',
    'Sub 2 User/hat.wav',
  ])
  expect(patterns[0].tracks[0].files).toBeUndefined()
})
