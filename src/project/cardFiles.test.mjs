import { expect, test } from 'bun:test'

import { listFolder, nearestFolder, searchFiles, sortPaths } from './cardFiles'

const files = sortPaths([
  'User/drums/kick-10.wav',
  'User/drums/kick-2.wav',
  'User/drums/live/snare.wav',
  'User/drums 2/hat.wav',
  'top.wav',
])

test('a folder lists its own files in natural order and counts nested ones', () => {
  expect(listFolder(files, 'User/drums/')).toEqual({
    folders: [['live', 1]],
    files: ['User/drums/kick-2.wav', 'User/drums/kick-10.wav'],
  })
  expect(listFolder(files, '')).toEqual({
    folders: [['User', 4]],
    files: ['top.wav'],
  })
})

test('a deleted folder opens at its nearest existing parent', () => {
  expect(nearestFolder(files, 'User/drums/old/take/')).toBe('User/drums/')
  expect(nearestFolder(files, 'Gone/')).toBe('')
})

test('search matches every word anywhere in the path', () => {
  expect(searchFiles(files, 'LIVE drums')).toEqual([
    'User/drums/live/snare.wav',
  ])
})
