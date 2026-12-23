import { expect, test } from 'bun:test'

import { groupUsage } from '../project/usage'
import { wavetableRows } from './wavetables'

const pool = {
  slots: {
    1: 'shared.wav',
  },
  internal: {},
  wavetables: {
    1: 'shared.wav',
    2: 'shared.wav',
    85: 'missing.wav',
  },
  missingWavetables: [85],
  usage: {
    limitations: [],
    bySlot: {
      1: [{ pattern: 'A01', track: 'T1', machine: 'Single Player' }],
    },
    wavetables: {
      2: [
        { pattern: 'B03', track: 'T6', machine: 'Wavefinder', oscillator: 2 },
      ],
    },
  },
}

test('slot filters retain empty rows in All and distinguish duplicate files', () => {
  const rows = wavetableRows(pool)

  expect(rows.All).toHaveLength(128)
  expect(rows.Used).toEqual([1, 2])
  expect(rows.Unused).toEqual([85])
  expect(rows.Missing).toEqual([85])
  expect(rows.status[1]).toBe('Used indirectly')
  expect(rows.indicator[1]).toBe('indirect')
  expect(rows.indicator[2]).toBe('used')
})

test('wavetable details include only assignments in the wavetable pool', () => {
  const groups = groupUsage(pool, 1, 'wavetable')

  expect(groups).toHaveLength(1)
  expect(groups[0][0]).toBe('B03')
  expect([...groups[0][1].get('T6 · Wavefinder · Osc 2')]).toEqual([2])
})

test('incomplete decoding never marks a wavetable unused', () => {
  const rows = wavetableRows({
    ...pool,
    usage: {
      ...pool.usage,
      limitations: ['Unrecognized format'],
    },
  })

  expect(rows.status[85]).toBe('Unconfirmed · Missing')
})
