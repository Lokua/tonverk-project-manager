// macOS can't decode files that claim about 3 MHz or more. Factory waveforms
// go past 12 MHz, because their rate is what sets their pitch.
const maxSampleRate = 1_536_000

// Read the rate from a WAV header. Decoding at any other rate would resample
// the file and change its length.
export function readSampleRate(bytes: ArrayBuffer) {
  const view = new DataView(bytes)
  const format = findFormat(view)

  return format === undefined ? undefined : view.getUint32(format + 4, true)
}

// Divide a rate that is too high to decode, in the loaded copy of the file.
// Return the divisor, which is 1 when the header is left alone.
export function reduceSampleRate(bytes: ArrayBuffer) {
  const view = new DataView(bytes)
  const format = findFormat(view)

  if (format === undefined) {
    return 1
  }

  const rate = view.getUint32(format + 4, true)

  if (rate <= maxSampleRate) {
    return 1
  }

  const divisor = Math.ceil(rate / maxSampleRate)
  const reducedRate = Math.round(rate / divisor)
  const bytesPerFrame = view.getUint16(format + 12, true)
  view.setUint32(format + 4, reducedRate, true)
  view.setUint32(format + 8, reducedRate * bytesPerFrame, true)

  return divisor
}

// Find where the contents of the format chunk start.
function findFormat(view: DataView) {
  const chunkHeaderSize = 8
  const formatSize = 16
  let offset = 12

  while (offset + chunkHeaderSize + formatSize <= view.byteLength) {
    const isFormat = view.getUint32(offset) === 0x666d7420

    if (isFormat) {
      return offset + chunkHeaderSize
    }

    const size = view.getUint32(offset + 4, true)
    // Chunks are padded to an even length.
    offset += chunkHeaderSize + size + (size % 2)
  }

  return undefined
}
