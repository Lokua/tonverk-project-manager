import { expect, test } from 'bun:test'

import { getBanks, slotNumber, slotLabel } from './pools'

test('empty banks expose Off followed by each regular ID exactly once', () => {
  const ids = getBanks({}).flatMap((bank) => bank.ids)

  expect(ids).toEqual(Array.from({ length: 1024 }, (_, i) => i))
})

test('slot 128 belongs to B and internal IDs never count toward a bank', () => {
  const banks = getBanks({
    128: 'snare.wav',
    7905: 'snare.wav',
  })

  expect(banks.map((bank) => bank.used)).toEqual([0, 1, 0, 0, 0, 0, 0, 0])
})

test('bank labels restart at zero without changing the stored slot', () => {
  const [a, b] = getBanks({
    128: 'oh-dawn.wav',
  })

  expect(a.capacity).toBe(127)
  expect(b.ids[0]).toBe(128)
  expect(slotNumber(b.ids[0])).toBe(0)
  expect(slotLabel(128)).toBe('B0')
  expect(slotLabel(1023)).toBe('H127')
  expect(slotLabel(7905)).toBe('ID 7905')
})
