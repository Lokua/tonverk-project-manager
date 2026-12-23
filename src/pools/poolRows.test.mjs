import { expect, test } from 'bun:test'

import { poolRows } from './poolRows'

const pool = {
  slots: {
    128: 'User/one.wav',
    129: 'User/two.wav',
    550: 'User/one.wav',
    551: 'User/missing.wav',
  },
  internal: {
    7733: '/mnt/sdcard/User/two.wav',
  },
  missingSamples: [551],
  usage: {
    bySlot: {
      550: [{}],
      7733: [{}],
    },
    limitations: [],
  },
}

test('bank and internal hits make matching files indirectly used', () => {
  const rows = poolRows(pool, 'sample', [128, 129, 130])

  expect(rows.All).toEqual([128, 129, 130])
  expect(rows.Unused).toEqual([])
  expect(rows.Used).toEqual([128, 129])
  expect(rows.Missing).toEqual([])
  expect(rows.Empty).toEqual([130])
  expect(rows.status[128]).toBe('Used indirectly')
  expect(rows.status[129]).toBe('Used indirectly')
  expect(rows.indicator[128]).toBe('indirect')
  expect(rows.indicator[130]).toBeUndefined()
})

test('missing files retain their usage classification and get a red indicator', () => {
  const rows = poolRows(pool, 'sample', [550, 551, 552])

  expect(rows.Used).toEqual([550])
  expect(rows.Unused).toEqual([551])
  expect(rows.Missing).toEqual([551])
  expect(rows.indicator[550]).toBe('used')
  expect(rows.indicator[551]).toBe('missing')
  expect(rows.status[551]).toBe('Unused · Missing')
})

test('an empty slot referenced by a pattern is used and missing', () => {
  const rows = poolRows(
    {
      ...pool,
      slots: {},
    },
    'sample',
    [550],
  )

  expect(rows.Used).toEqual([550])
  expect(rows.Missing).toEqual([550])
  expect(rows.status[550]).toBe('Used · Empty')
})

test('A15 stays in Used when Subtracks reach its file through internal IDs', () => {
  const path = 'User/2026/drums/events/bd-a4-gnarly.wav'
  const project = {
    ...pool,
    slots: {
      15: path,
      16: 'Other/bd-a4-gnarly.wav',
    },
    internal: {
      7909: path,
      8010: path,
      8039: path,
    },
    usage: {
      limitations: [],
      bySlot: {
        7909: [{ pattern: 'C03' }],
        8010: [{ pattern: 'C11' }, { pattern: 'G10' }],
        8039: [{ pattern: 'A02' }, { pattern: 'C05' }, { pattern: 'G06' }],
      },
    },
  }

  const rows = poolRows(project, 'sample', [15, 16])

  expect(rows.Used).toEqual([15])
  expect(rows.Unused).toEqual([16])
  expect(rows.indicator[15]).toBe('indirect')
  expect(rows.status[15]).toBe('Used indirectly')
})
