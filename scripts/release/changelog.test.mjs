import { expect, test } from 'bun:test'

import { releaseNotes } from './changelog.mjs'

const released = `# Changelog

## Unreleased

## 0.2.0 - 2027-01-05

### Added

- Downloads.

## 0.1.0 - 2026-12-22

First version.
`

test('uses only the entries for the version', () => {
  expect(releaseNotes(released, '0.2.0')).toBe('### Added\n\n- Downloads.')
  expect(releaseNotes(released, '0.1.0')).toBe('First version.')
})

test('stops when the version has no entries', () => {
  expect(() => releaseNotes(released, '0.3.0')).toThrow('no entries for 0.3.0')
})

test('stops when changes are still unreleased', () => {
  const changelog = released.replace(
    '## Unreleased\n',
    '## Unreleased\n\n- A fix.\n',
  )
  expect(() => releaseNotes(changelog, '0.2.0')).toThrow('Unreleased')
})
