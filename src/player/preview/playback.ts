import type { LoopMode } from '../../project/preferences'

// Repeat the interior in reverse so neither endpoint plays twice.
export function pingPongBuffer(buffer: AudioBuffer) {
  if (buffer.length < 3) {
    return buffer
  }

  const result = new AudioBuffer({
    length: 2 * (buffer.length - 1),
    sampleRate: buffer.sampleRate,
    numberOfChannels: buffer.numberOfChannels,
  })

  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const input = buffer.getChannelData(channel)
    const output = result.getChannelData(channel)
    fillPingPongChannel(input, output)
  }

  return result
}

export function fillPingPongChannel(input: Float32Array, output: Float32Array) {
  output.set(input)
  output.set(input.subarray(1, -1), input.length)
  output.subarray(input.length).reverse()
}

export function seekFrame(fraction: number, length: number) {
  return Math.round(Math.min(1, Math.max(0, fraction)) * (length - 1))
}

export function playbackFrame(mode: LoopMode, elapsed: number, length: number) {
  const last = length - 1

  if (mode === 'once' || !last) {
    return Math.min(last, elapsed)
  }

  if (mode === 'loop') {
    return elapsed % length
  }

  const phase = elapsed % (last * 2)

  return last - Math.abs(phase - last)
}

export function listChannels(buffer: AudioBuffer) {
  return Array.from(
    {
      length: buffer.numberOfChannels,
    },
    (_, channel) => buffer.getChannelData(channel),
  )
}
