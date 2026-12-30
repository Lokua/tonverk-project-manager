import { expect, test } from 'bun:test'

import { formatNotices } from './format.mjs'

test('prints a shared license once, under every component that uses it', () => {
  const notices = formatNotices([
    {
      name: 'second 2.0.0',
      license: 'MIT',
      url: 'https://example.com/second',
      texts: ['Copyright Someone\r\n\r\nPermission is\r\ngranted.\r\n'],
    },
    {
      name: 'first 1.0.0',
      license: 'MIT',
      url: 'https://example.com/first',
      texts: ['Copyright Someone\n\nPermission is granted.'],
    },
  ])

  expect(notices.match(/Copyright Someone/g)).toHaveLength(1)
  expect(notices).toContain('first 1.0.0 (MIT)\n  https://example.com/first')
  expect(notices).toContain('second 2.0.0 (MIT)\n  https://example.com/second')
})

test('keeps licenses with different copyright holders', () => {
  const notices = formatNotices([
    {
      name: 'first 1.0.0',
      url: 'https://example.com/first',
      texts: ['Copyright One'],
    },
    {
      name: 'second 2.0.0',
      url: 'https://example.com/second',
      texts: ['Copyright Two'],
    },
  ])

  expect(notices).toContain('Copyright One')
  expect(notices).toContain('Copyright Two')
})
