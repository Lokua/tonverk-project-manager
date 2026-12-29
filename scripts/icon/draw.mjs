const colors = {
  background: '#121417',
  edge: '#343942',
  cell: '#86aff6',
  empty: '#5c626d',
}

// Columns and rows of the T in a grid of three by three.
const cells = [
  [0, 0],
  [1, 0],
  [2, 0],
  [1, 1],
  [1, 2],
]

const emptyCells = [
  [0, 1],
  [2, 1],
  [0, 2],
  [2, 2],
]

const master = {
  tile: 824,
  radius: 185,
  edge: 8,
  cell: 160,
  gap: 32,
  cellRadius: 20,
  empty: 36,
}

// Smaller icons are drawn on whole pixels, so the cells stay sharp. The keys
// are tile sizes.
const small = {
  16: { radius: 3, edge: 0, cell: 4, gap: 1, cellRadius: 0, empty: 0 },
  20: { radius: 4, edge: 0, cell: 4, gap: 1, cellRadius: 0, empty: 0 },
  24: { radius: 5, edge: 0, cell: 6, gap: 1, cellRadius: 1, empty: 2 },
  26: { radius: 6, edge: 0, cell: 6, gap: 1, cellRadius: 1, empty: 2 },
  32: { radius: 7, edge: 0, cell: 6, gap: 2, cellRadius: 1, empty: 2 },
  40: { radius: 9, edge: 0, cell: 8, gap: 2, cellRadius: 1, empty: 2 },
  48: { radius: 11, edge: 1, cell: 10, gap: 2, cellRadius: 1, empty: 2 },
  52: { radius: 12, edge: 1, cell: 10, gap: 2, cellRadius: 1, empty: 2 },
  64: { radius: 14, edge: 1, cell: 12, gap: 3, cellRadius: 1.5, empty: 2 },
}

/** Draw the icon as RGBA pixels, with an equal margin around its tile. */
export function drawIcon(size, tile = size) {
  const pixels = Buffer.alloc(size * size * 4)

  for (const shape of layOutShapes(tile, (size - tile) / 2)) {
    fillShape(pixels, size, shape)
  }

  return pixels
}

function layOutShapes(tile, margin) {
  const { radius, edge, cell, gap, cellRadius, empty } =
    small[tile] ?? scaleMaster(tile)
  const grid = margin + (tile - cell * 3 - gap * 2) / 2
  const emptyInset = (cell - empty) / 2
  const place = ([column, row], inset, width, shapeRadius, color) => ({
    x: grid + column * (cell + gap) + inset,
    y: grid + row * (cell + gap) + inset,
    width,
    radius: shapeRadius,
    color,
  })

  return [
    {
      x: margin,
      y: margin,
      width: tile,
      radius,
      color: edge ? colors.edge : colors.background,
    },
    {
      x: margin + edge,
      y: margin + edge,
      width: tile - edge * 2,
      radius: radius - edge,
      color: colors.background,
    },
    ...cells.map((position) => {
      return place(position, 0, cell, cellRadius, colors.cell)
    }),
    ...emptyCells.map((position) => {
      return place(position, emptyInset, empty, empty / 9, colors.empty)
    }),
  ].filter(({ width }) => width > 0)
}

function scaleMaster(tile) {
  const scale = tile / master.tile

  return Object.fromEntries(
    Object.entries(master).map(([key, value]) => [key, value * scale]),
  )
}

function fillShape(pixels, size, { x, y, width, radius, color }) {
  const rgb = [1, 3, 5].map((start) => {
    return parseInt(color.slice(start, start + 2), 16)
  })
  const first = (start) => Math.max(0, Math.floor(start))
  const last = (start) => Math.min(size, Math.ceil(start + width))

  for (let row = first(y); row < last(y); row++) {
    for (let column = first(x); column < last(x); column++) {
      const coverage = measureCoverage(
        column + 0.5 - x - width / 2,
        row + 0.5 - y - width / 2,
        width / 2,
        radius,
      )
      blend(pixels, (row * size + column) * 4, rgb, coverage)
    }
  }
}

/** How much of a pixel a rounded square covers, from 0 to 1. */
function measureCoverage(x, y, halfWidth, radius) {
  // Fold all four corners onto one, then measure from its center.
  const cornerX = Math.abs(x) - halfWidth + radius
  const cornerY = Math.abs(y) - halfWidth + radius

  // Outside the corner's center on both axes, the edge is an arc. Elsewhere it
  // is the nearest straight side.
  const distance =
    Math.hypot(Math.max(cornerX, 0), Math.max(cornerY, 0)) +
    Math.min(Math.max(cornerX, cornerY), 0) -
    radius

  // A pixel centered on the edge is half covered.
  return Math.min(1, Math.max(0, 0.5 - distance))
}

function blend(pixels, offset, rgb, coverage) {
  const below = pixels[offset + 3] / 255
  const alpha = coverage + below * (1 - coverage)

  if (alpha === 0) {
    return
  }

  rgb.forEach((value, channel) => {
    // Weigh each color by how much of the pixel it ends up covering.
    const mixed =
      value * coverage + pixels[offset + channel] * below * (1 - coverage)
    pixels[offset + channel] = Math.round(mixed / alpha)
  })
  pixels[offset + 3] = Math.round(alpha * 255)
}
