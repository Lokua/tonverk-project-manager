import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { $, write } from 'bun'

import { drawIcon } from './draw.mjs'
import { encodePng, encodeWindowsResource } from './encode.mjs'

const folder = resolve('assets/icon')
const windowsSizes = [16, 20, 24, 32, 40, 48, 64, 256]

// Apple's icons leave a margin around the tile. The smallest size has no room
// for one.
const macTiles = {
  16: 16,
  32: 26,
  64: 52,
  128: 103,
  256: 206,
  512: 412,
  1024: 824,
}

if (process.platform !== 'darwin') {
  throw new Error('Updating the icon requires macOS.')
}

await writeMacIcon()
await write(
  join(folder, 'windows.res'),
  encodeWindowsResource(
    windowsSizes.map((size) => ({
      size,
      pixels: drawIcon(size),
    })),
  ),
)
await write(join(folder, 'linux.png'), encodePng(drawIcon(256), 256))
await write(join(folder, 'linux-window.rgba'), drawIcon(128))

async function writeMacIcon() {
  const temporary = await mkdtemp(join(tmpdir(), 'tonverk-icon-'))
  const iconset = join(temporary, 'mac.iconset')
  await mkdir(iconset)

  try {
    for (const points of [16, 32, 128, 256, 512]) {
      await writeMacImage(iconset, `icon_${points}x${points}.png`, points)
      await writeMacImage(
        iconset,
        `icon_${points}x${points}@2x.png`,
        points * 2,
      )
    }

    await $`iconutil -c icns ${iconset} -o ${join(folder, 'mac.icns')}`
  } finally {
    await rm(temporary, {
      recursive: true,
    })
  }
}

async function writeMacImage(iconset, name, size) {
  const pixels = drawIcon(size, macTiles[size])
  await write(join(iconset, name), encodePng(pixels, size))
}
