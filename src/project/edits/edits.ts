import type { ProjectEdits, SlotEdits } from '../bridge'
import type { PatternEdit } from '../patterns'
import type { AudioKind, Pools, SlotFiles } from '../pools'
import { cardPath } from '../usage'

/*
  Unsaved edits, described by where each saved slot's contents are now. `at`
  maps a slot to the saved slot whose contents it holds. `files` holds new
  file choices by saved slot, with null for a cleared one. Pattern references
  belong to the contents, so they follow every move and swap.
*/
type Layout = {
  at: Record<number, number>
  files: Record<number, string | null>
}

// Samples and wavetables have separate slots.
export type Edits = Record<AudioKind, Layout> & {
  // Applied in order, after the slots.
  patterns: PatternEdit[]
}

const saved: Layout = {
  at: {},
  files: {},
}

export const noEdits: Edits = {
  sample: saved,
  wavetable: saved,
  patterns: [],
}

export function originOf(edits: Edits, kind: AudioKind, slot: number) {
  return edits[kind].at[slot] ?? slot
}

export function hasNewFile(edits: Edits, kind: AudioKind, slot: number) {
  return edits[kind].files[originOf(edits, kind, slot)] !== undefined
}

export function holderOf({ at }: Layout, origin: number) {
  const slot = Object.keys(at).find((key) => at[Number(key)] === origin)

  return slot === undefined ? origin : Number(slot)
}

export function slotsOf(pools: Pools, kind: AudioKind) {
  return kind === 'wavetable' ? pools.wavetables : pools.slots
}

export function usageOf(pools: Pools, kind: AudioKind) {
  return kind === 'wavetable' ? pools.usage.wavetables : pools.usage.bySlot
}

function missingOf(pools: Pools, kind: AudioKind) {
  return kind === 'wavetable' ? pools.missingWavetables : pools.missingSamples
}

export function pathAt(
  pools: Pools,
  edits: Edits,
  kind: AudioKind,
  slot: number,
) {
  const origin = originOf(edits, kind, slot)
  const file = edits[kind].files[origin]

  return file === undefined ? slotsOf(pools, kind)[origin] : (file ?? undefined)
}

// Return the same edits when nothing changes. A null path clears the slot.
export function assignSlot(
  edits: Edits,
  pools: Pools,
  kind: AudioKind,
  slot: number,
  path: string | null,
): Edits {
  const origin = originOf(edits, kind, slot)
  const saved = slotsOf(pools, kind)[origin]
  const current = pathAt(pools, edits, kind, slot)

  if (!slot || isSameFile(current, path)) {
    return edits
  }

  const files = { ...edits[kind].files }

  if (isSameFile(saved, path)) {
    delete files[origin]
  } else {
    files[origin] = path
  }

  return dropIdleMoves(pools, kind, {
    ...edits,
    [kind]: {
      ...edits[kind],
      files,
    },
  })
}

// Moving to an empty slot is a swap with nothing.
export function exchangeSlots(
  edits: Edits,
  pools: Pools,
  kind: AudioKind,
  a: number,
  b: number,
): Edits {
  if (!a || !b || a === b) {
    return edits
  }

  return dropIdleMoves(pools, kind, {
    ...edits,
    [kind]: {
      ...edits[kind],
      at: {
        ...edits[kind].at,
        [a]: originOf(edits, kind, b),
        [b]: originOf(edits, kind, a),
      },
    },
  })
}

// Forget moves that no longer change anything.
function dropIdleMoves(pools: Pools, kind: AudioKind, edits: Edits): Edits {
  const { at, files } = edits[kind]

  function isBackHome(slot: number) {
    return at[slot] === slot
  }

  // A cleared slot still has its saved file to restore, so it isn't vacant.
  function isVacant(slot: number) {
    const current = pathAt(pools, edits, kind, slot)
    const saved = slotsOf(pools, kind)[originOf(edits, kind, slot)]

    return current === undefined && saved === undefined
  }

  function isVacantSwap(slot: number) {
    const other = at[slot]
    const isSwap = at[other] === slot

    return isSwap && isVacant(slot) && isVacant(other)
  }

  const moves = Object.entries(at).filter(([key]) => {
    const slot = Number(key)

    return !isBackHome(slot) && !isVacantSwap(slot)
  })

  return {
    ...edits,
    [kind]: {
      at: Object.fromEntries(moves),
      files,
    },
  }
}

// Show the pool as it will be after saving.
export function applyEdits(pools: Pools, edits: Edits): Pools {
  const samples = applyLayout(pools, edits, 'sample')
  const waves = applyLayout(pools, edits, 'wavetable')

  if (!samples && !waves) {
    return pools
  }

  return {
    ...pools,
    slots: samples?.slots ?? pools.slots,
    wavetables: waves?.slots ?? pools.wavetables,
    missingSamples: samples?.missing ?? pools.missingSamples,
    missingWavetables: waves?.missing ?? pools.missingWavetables,
    usage: {
      ...pools.usage,
      bySlot: samples?.usage ?? pools.usage.bySlot,
      wavetables: waves?.usage ?? pools.usage.wavetables,
    },
  }
}

// New files come from the card's list, so only files that were already
// missing still are.
function applyLayout(pools: Pools, edits: Edits, kind: AudioKind) {
  const touched = touchedSlots(edits[kind])

  if (!touched.length) {
    return undefined
  }

  const slots: SlotFiles = { ...slotsOf(pools, kind) }
  const usage = { ...usageOf(pools, kind) }
  const missing = new Set(missingOf(pools, kind))

  for (const slot of touched) {
    const origin = originOf(edits, kind, slot)
    const path = pathAt(pools, edits, kind, slot)
    const hits = usageOf(pools, kind)[origin]
    delete slots[slot]
    delete usage[slot]
    missing.delete(slot)

    if (path !== undefined) {
      slots[slot] = path
    }

    if (hits) {
      usage[slot] = hits
    }

    if (
      !hasNewFile(edits, kind, slot) &&
      missingOf(pools, kind).includes(origin)
    ) {
      missing.add(slot)
    }
  }

  return {
    slots,
    usage,
    missing: [...missing],
  }
}

function touchedSlots(layout: Layout) {
  const origins = Object.keys(layout.files).map(Number)

  return [
    ...new Set([
      ...Object.keys(layout.at).map(Number),
      ...origins.map((origin) => holderOf(layout, origin)),
    ]),
  ]
}

// Describe the edits to the native writer.
export function toProjectEdits(pools: Pools, edits: Edits): ProjectEdits {
  return {
    samples: toSlotEdits(pools, edits, 'sample'),
    wavetables: toSlotEdits(pools, edits, 'wavetable'),
    patterns: edits.patterns,
  }
}

function toSlotEdits(pools: Pools, edits: Edits, kind: AudioKind): SlotEdits {
  return {
    assignments: touchedSlots(edits[kind])
      .map((id) => ({
        id,
        before: slotsOf(pools, kind)[id] ?? null,
        after: pathAt(pools, edits, kind, id) ?? null,
      }))
      .filter(({ before, after }) => before !== after),
    moves: Object.entries(edits[kind].at).map(([slot, origin]) => [
      origin,
      Number(slot),
    ]),
  }
}

function isSameFile(a?: string | null, b?: string | null) {
  return (a ? cardPath(a) : '') === (b ? cardPath(b) : '')
}
