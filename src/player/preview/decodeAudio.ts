import type { AudioKind } from '../../project/pools'
import { readSampleRate, reduceSampleRate } from './waveFile'

const sampleRate = 48_000

export function decodeAudio(kind: AudioKind, bytes: ArrayBuffer) {
  if (kind === 'wavetable') {
    // A wavetable's length says how many waves it has, so keep it exact.
    return decodeAtRate(bytes, readSampleRate(bytes) || sampleRate)
  }

  return decodeSample(bytes)
}

async function decodeSample(bytes: ArrayBuffer) {
  const divisor = reduceSampleRate(bytes)
  // Slowing the file and the decoder equally gives the same frames as decoding
  // the original, so only the buffer's rate needs correcting.
  const decoded = await decodeAtRate(bytes, sampleRate / divisor)

  return divisor === 1 ? decoded : copyAtRate(decoded, sampleRate)
}

function decodeAtRate(bytes: ArrayBuffer, rate: number) {
  return new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes)
}

function copyAtRate(buffer: AudioBuffer, rate: number) {
  const copy = new AudioBuffer({
    length: buffer.length,
    numberOfChannels: buffer.numberOfChannels,
    sampleRate: rate,
  })

  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    copy.copyToChannel(buffer.getChannelData(channel), channel)
  }

  return copy
}
