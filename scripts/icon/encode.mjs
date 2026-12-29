import { crc32, deflateSync } from 'node:zlib'

const iconType = 3
const iconGroupType = 14
const usEnglish = 0x0409

/** Encode RGBA pixels as a PNG. */
export function encodePng(pixels, size) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  // Eight bits per channel, in RGBA.
  header.set([8, 6], 8)

  // Each row starts with its filter type. Zero means unfiltered.
  const rows = Array.from({ length: size }, (_, row) => {
    return Buffer.concat([
      Buffer.alloc(1),
      pixels.subarray(row * size * 4, (row + 1) * size * 4),
    ])
  })

  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    encodePngChunk('IHDR', header),
    encodePngChunk('IDAT', deflateSync(Buffer.concat(rows), { level: 9 })),
    encodePngChunk('IEND', Buffer.alloc(0)),
  ])
}

/**
 * Encode images as icon 1 in a compiled Windows resource file. Microsoft's
 * linker accepts it as is, so building needs no resource compiler.
 */
export function encodeWindowsResource(images) {
  const icons = images.map(({ size, pixels }, index) => ({
    id: index + 1,
    size,
    // Windows expects PNG only for the largest size.
    data: size === 256 ? encodePng(pixels, size) : encodeBitmap(pixels, size),
  }))

  return Buffer.concat([
    // An empty entry marks the file as 32-bit resources.
    encodeResource(0, 0, Buffer.alloc(0), 0),
    ...icons.map(({ id, data }) => encodeResource(iconType, id, data)),
    encodeResource(iconGroupType, 1, encodeIconGroup(icons)),
  ])
}

function encodePngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const length = Buffer.alloc(4)
  const checksum = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  checksum.writeUInt32BE(crc32(body))

  return Buffer.concat([length, body, checksum])
}

function encodeBitmap(pixels, size) {
  const header = Buffer.alloc(40)
  header.writeUInt32LE(40, 0)
  header.writeInt32LE(size, 4)
  // The height counts the image and the mask that follows it.
  header.writeInt32LE(size * 2, 8)
  header.writeUInt16LE(1, 12)
  header.writeUInt16LE(32, 14)

  // Bitmaps store BGRA, from the bottom row up.
  const image = Buffer.alloc(size * size * 4)
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const from = (row * size + column) * 4
      const to = ((size - 1 - row) * size + column) * 4
      const [red, green, blue, alpha] = pixels.subarray(from, from + 4)
      image.set([blue, green, red, alpha], to)
    }
  }

  // One bit per pixel, with rows padded to four bytes. It stays empty because
  // the alpha channel already holds the shape.
  const mask = Buffer.alloc(Math.ceil(size / 32) * 4 * size)

  return Buffer.concat([header, image, mask])
}

function encodeIconGroup(icons) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(icons.length, 4)

  const entries = icons.map(({ id, size, data }) => {
    const entry = Buffer.alloc(14)
    // Zero stands for 256, which doesn't fit in a byte.
    entry.set([size % 256, size % 256], 0)
    entry.writeUInt16LE(1, 4)
    entry.writeUInt16LE(32, 6)
    entry.writeUInt32LE(data.length, 8)
    entry.writeUInt16LE(id, 12)
    return entry
  })

  return Buffer.concat([header, ...entries])
}

function encodeResource(type, id, data, language = usEnglish) {
  const header = Buffer.alloc(32)
  header.writeUInt32LE(data.length, 0)
  header.writeUInt32LE(header.length, 4)
  // 0xffff means a number follows instead of a name.
  header.writeUInt16LE(0xffff, 8)
  header.writeUInt16LE(type, 10)
  header.writeUInt16LE(0xffff, 12)
  header.writeUInt16LE(id, 14)
  header.writeUInt16LE(language, 22)
  const padding = Buffer.alloc((4 - (data.length % 4)) % 4)

  return Buffer.concat([header, data, padding])
}
