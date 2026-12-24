import { expect, test } from 'bun:test'

import { fillPingPongChannel, playbackFrame, seekFrame } from './playback'

test('seeking stays within the playable frames, including the right edge', () => {
  expect(seekFrame(-0.1, 101)).toBe(0)
  expect(seekFrame(0.25, 101)).toBe(25)
  expect(seekFrame(1, 101)).toBe(100)
})

test('ping-pong audio and cursor turn together without repeating endpoints', () => {
  const samples = new Float32Array([0, 1, 2, 3])
  const cycle = new Float32Array(6)
  fillPingPongChannel(samples, cycle)
  const frames = Array.from({ length: 8 }, (_, i) =>
    playbackFrame('ping-pong', i, samples.length),
  )

  expect([...cycle]).toEqual([0, 1, 2, 3, 2, 1])
  expect(frames).toEqual([...cycle, 0, 1])
  expect([...samples]).toEqual([0, 1, 2, 3])
})

test('one-shots stop at the last frame and forward loops wrap', () => {
  expect(playbackFrame('once', 6, 5)).toBe(4)
  expect(playbackFrame('loop', 6, 5)).toBe(1)
  expect(playbackFrame('ping-pong', 6, 1)).toBe(0)
})
