import { expect, mock, test } from 'bun:test'

import { drawWaveform } from './render'

test('includes an impulse at the last sample in the last waveform column', () => {
  const samples = new Float32Array(61)
  samples[60] = 1
  const context = {
    beginPath: mock(),
    clip: mock(),
    closePath: mock(),
    fill: mock(),
    fillRect: mock(),
    lineTo: mock(),
    moveTo: mock(),
    rect: mock(),
    restore: mock(),
    save: mock(),
    scale: mock(),
    stroke: mock(),
  }
  const canvas = {
    clientWidth: 7,
    clientHeight: 40,
    getContext: () => context,
  }
  const buffer = {
    numberOfChannels: 1,
    getChannelData: () => samples,
  }

  const browser = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const style = Object.getOwnPropertyDescriptor(globalThis, 'getComputedStyle')
  globalThis.window = {
    devicePixelRatio: 2,
  }
  globalThis.getComputedStyle = () => ({
    color: '#000',
    borderTopColor: '#000',
  })

  try {
    drawWaveform(canvas, buffer)
  } finally {
    restoreGlobal('window', browser)
    restoreGlobal('getComputedStyle', style)
  }

  expect(canvas.width).toBe(14)
  expect(canvas.height).toBe(80)
  expect(context.lineTo).toHaveBeenCalledWith(6.5, 0)
})

function restoreGlobal(name, descriptor) {
  if (descriptor) {
    Object.defineProperty(globalThis, name, descriptor)
  } else {
    delete globalThis[name]
  }
}
