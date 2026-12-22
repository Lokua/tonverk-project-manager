import { expect, test } from 'bun:test'

import { displayCardPath, groupUsage } from './usage'

test('same-file assignments keep their own IDs and exclude unrelated files', () => {
  const hit = {
    pattern: 'A01',
    track: 'T3',
    machine: 'Subtracks',
    subtrack: '1',
  }
  const pool = {
    slots: {
      141: 'User/cy.wav',
    },
    internal: {
      7739: '/mnt/sdcard/User/cy.wav',
      7905: 'User/cy.wav',
      7906: 'Other/cy.wav',
    },
    usage: {
      bySlot: {
        7739: [hit],
        7905: [hit],
        7906: [hit],
      },
    },
  }

  const groups = groupUsage(pool, 141)

  expect(groups).toHaveLength(1)
  expect([...groups[0][1].get('T3 · Subtracks 1')]).toEqual([7739, 7905])
})

test('recordings display from the card root in either stored path format', () => {
  const recording = 'User/Recordings/SDRONE.wav'

  expect(displayCardPath(`/mnt/sdcard/${recording}`)).toBe(
    '/User/Recordings/SDRONE.wav',
  )
  expect(displayCardPath(recording)).toBe('/User/Recordings/SDRONE.wav')
})
