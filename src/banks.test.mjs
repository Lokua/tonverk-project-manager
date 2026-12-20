import { expect, test } from 'bun:test'

import { getBanks } from './banks'

test('empty banks expose each regular ID exactly once, starting at 1', () => {
  const ids = getBanks({}).flatMap((bank) => bank.ids)

  expect(ids).toEqual(Array.from({ length: 1023 }, (_, i) => i + 1))
})

test('slot 128 belongs to B and internal IDs never count toward a bank', () => {
  const banks = getBanks({
    128: 'snare.wav',
    7905: 'snare.wav',
  })

  expect(banks.map((bank) => bank.used)).toEqual([0, 1, 0, 0, 0, 0, 0, 0])
})
