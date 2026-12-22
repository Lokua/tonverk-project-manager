// Read the rate from a WAV header. Decoding at any other rate would resample
// the file and change its length.
export function readSampleRate(bytes: ArrayBuffer) {
  const view = new DataView(bytes)
  const chunkHeaderSize = 8
  let offset = 12

  while (offset + 16 <= view.byteLength) {
    const isFormat = view.getUint32(offset) === 0x666d7420

    if (isFormat) {
      return view.getUint32(offset + chunkHeaderSize + 4, true)
    }

    const size = view.getUint32(offset + 4, true)
    // Chunks are padded to an even length.
    offset += chunkHeaderSize + size + (size % 2)
  }

  return undefined
}
