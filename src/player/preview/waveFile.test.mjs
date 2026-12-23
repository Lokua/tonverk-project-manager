import { expect, test } from 'bun:test'

import { readSampleRate, reduceSampleRate } from './waveFile'

test('reduces a sample rate that is too high to decode', () => {
  const bytes = createWave(12_290_123)

  expect(reduceSampleRate(bytes)).toBe(9)
  expect(readSampleRate(bytes)).toBe(1_365_569)
  expect(new DataView(bytes).getUint32(28, true)).toBe(2_731_138)
})

test('leaves an ordinary sample rate alone', () => {
  const bytes = createWave(48_000)

  expect(reduceSampleRate(bytes)).toBe(1)
  expect(bytes).toEqual(createWave(48_000))
})

function createWave(sampleRate) {
  const bytes = new ArrayBuffer(46)
  const view = new DataView(bytes)
  const bytesPerFrame = 2

  new Uint8Array(bytes).set(new TextEncoder().encode('RIFF\0\0\0\0WAVEfmt '))
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * bytesPerFrame, true)
  view.setUint16(32, bytesPerFrame, true)
  view.setUint16(34, 16, true)

  return bytes
}
