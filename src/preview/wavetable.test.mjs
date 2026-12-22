import { expect, test } from 'bun:test'

import { formatNote, noteFrequency } from './notes'
import { readSampleRate } from './waveFile'
import {
  createWavetable,
  getWaveSize,
  interpolateWave,
  positionToSpot,
  spotToPosition,
} from './wavetable'

// Each wave holds its own number, so picks and blends are easy to read.
function numberedWaves(count, waveSize) {
  return Float32Array.from(
    {
      length: count * waveSize,
    },
    (_, index) => Math.floor(index / waveSize),
  )
}

test('the file name sets the wave size, and 2048 is the default', () => {
  expect(getWaveSize('User/a/plain.wav')).toBe(2048)
  expect(getWaveSize('User/a/cool_wt1024.wav')).toBe(1024)
  expect(getWaveSize('User/a/strings_wt128r.wav')).toBe(128)
  expect(getWaveSize('User/a/odd_wt100.wav')).toBe(2048)
  expect(getWaveSize('User/a/typo_w512.wav')).toBe(2048)
  expect(getWaveSize('User/a_wt512/plain.wav')).toBe(2048)
})

test('counts whole waves and ignores a partial one', () => {
  expect(createWavetable([new Float32Array(4096)], 2048).count).toBe(2)
  expect(createWavetable([new Float32Array(5000)], 2048).count).toBe(2)
  expect(createWavetable([new Float32Array(2047)], 2048)).toBeUndefined()
})

test('picks 64 evenly spaced waves from a longer file', () => {
  const table = createWavetable([numberedWaves(127, 32)], 32)

  expect(table.count).toBe(64)
  expect(table.samples[0]).toBe(0)
  expect(table.samples[32]).toBe(2)
  expect(table.samples.at(-1)).toBe(126)
})

test('mixes stereo to mono', () => {
  const left = new Float32Array(32).fill(1)
  const right = new Float32Array(32)

  expect(createWavetable([left, right], 32).samples[0]).toBe(0.5)
})

test('blends neighboring waves up to the last one', () => {
  const table = createWavetable([numberedWaves(3, 32)], 32)

  expect(interpolateWave(table, 1)[0]).toBe(1)
  expect(interpolateWave(table, 1.25)[0]).toBe(1.25)
  expect(interpolateWave(table, 2)[31]).toBe(2)
})

test('a spot survives a trip through every whole wave', () => {
  for (let count = 2; count <= 64; count++) {
    for (let wave = 0; wave < count; wave++) {
      expect(spotToPosition(positionToSpot(wave, count), count)).toBe(wave)
    }
  }

  expect(spotToPosition(0.5, 8)).toBe(3.5)
  expect(positionToSpot(9, 8)).toBe(1)
  expect(positionToSpot(0, 1)).toBe(0)
})

test('finds the sample rate after other chunks', () => {
  const bytes = new ArrayBuffer(48)
  const view = new DataView(bytes)
  view.setUint32(12, 0x4a554e4b)
  view.setUint32(16, 3, true)
  view.setUint32(24, 0x666d7420)
  view.setUint32(28, 16, true)
  view.setUint32(36, 44_100, true)

  expect(readSampleRate(bytes)).toBe(44_100)
  expect(readSampleRate(new ArrayBuffer(4))).toBeUndefined()
})

test('names notes and tunes them to A4', () => {
  expect(formatNote(36)).toBe('C2')
  expect(formatNote(70)).toBe('A#4')
  expect(noteFrequency(69)).toBe(440)
  expect(noteFrequency(36)).toBeCloseTo(65.41, 2)
})
