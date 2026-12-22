import { type AudioKind, type Pool, type Samples, formatSlot } from './banks'
import type { ProjectEdits, SlotEdits } from './bridge'
import { cardPath, displayCardPath, fileAssignments, groupHits } from './usage'
import { fileName } from './cardFiles'
import type { PatternEdit } from './patterns'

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

export type Change = {
  key: string
  kind: AudioKind
  slot: number
  type: 'move' | 'swap' | 'add' | 'replace' | 'clear'
  // The other slot of a move or swap.
  from?: number
  before?: string
  after?: string
  impact: string
  revert: (edits: Edits) => Edits
}

export type Note = {
  text: string
  label: string
  // Follow the sample when reverting puts it in another slot.
  goTo?: number
  revert: (edits: Edits) => Edits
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

function holderOf({ at }: Layout, origin: number) {
  const slot = Object.keys(at).find((key) => at[Number(key)] === origin)

  return slot === undefined ? origin : Number(slot)
}

export function slotsOf(pool: Pool, kind: AudioKind) {
  return kind === 'wavetable' ? pool.wavetables : pool.slots
}

function usageOf(pool: Pool, kind: AudioKind) {
  return kind === 'wavetable' ? pool.usage.wavetables : pool.usage.bySlot
}

function missingOf(pool: Pool, kind: AudioKind) {
  return kind === 'wavetable' ? pool.missingWavetables : pool.missingSamples
}

function pathAt(pool: Pool, edits: Edits, kind: AudioKind, slot: number) {
  const origin = originOf(edits, kind, slot)
  const file = edits[kind].files[origin]

  return file === undefined ? slotsOf(pool, kind)[origin] : (file ?? undefined)
}

// Return the same edits when nothing changes. A null path clears the slot.
export function assignSlot(
  edits: Edits,
  pool: Pool,
  kind: AudioKind,
  slot: number,
  path: string | null,
): Edits {
  const origin = originOf(edits, kind, slot)
  const saved = slotsOf(pool, kind)[origin]
  const current = pathAt(pool, edits, kind, slot)

  if (!slot || isSameFile(current, path)) {
    return edits
  }

  const files = { ...edits[kind].files }

  if (isSameFile(saved, path)) {
    delete files[origin]
  } else {
    files[origin] = path
  }

  return dropIdleMoves(pool, kind, {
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
  pool: Pool,
  kind: AudioKind,
  a: number,
  b: number,
): Edits {
  if (!a || !b || a === b) {
    return edits
  }

  return dropIdleMoves(pool, kind, {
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
function dropIdleMoves(pool: Pool, kind: AudioKind, edits: Edits): Edits {
  const { at, files } = edits[kind]

  function isBackHome(slot: number) {
    return at[slot] === slot
  }

  // A cleared slot still has its saved file to restore, so it isn't vacant.
  function isVacant(slot: number) {
    const current = pathAt(pool, edits, kind, slot)
    const saved = slotsOf(pool, kind)[originOf(edits, kind, slot)]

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
export function applyEdits(pool: Pool, edits: Edits): Pool {
  const samples = applyLayout(pool, edits, 'sample')
  const waves = applyLayout(pool, edits, 'wavetable')

  if (!samples && !waves) {
    return pool
  }

  return {
    ...pool,
    slots: samples?.slots ?? pool.slots,
    wavetables: waves?.slots ?? pool.wavetables,
    missingSamples: samples?.missing ?? pool.missingSamples,
    missingWavetables: waves?.missing ?? pool.missingWavetables,
    usage: {
      ...pool.usage,
      bySlot: samples?.usage ?? pool.usage.bySlot,
      wavetables: waves?.usage ?? pool.usage.wavetables,
    },
  }
}

// New files come from the card's list, so only files that were already
// missing still are.
function applyLayout(pool: Pool, edits: Edits, kind: AudioKind) {
  const touched = touchedSlots(edits[kind])

  if (!touched.length) {
    return undefined
  }

  const slots: Samples = { ...slotsOf(pool, kind) }
  const usage = { ...usageOf(pool, kind) }
  const missing = new Set(missingOf(pool, kind))

  for (const slot of touched) {
    const origin = originOf(edits, kind, slot)
    const path = pathAt(pool, edits, kind, slot)
    const hits = usageOf(pool, kind)[origin]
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
      missingOf(pool, kind).includes(origin)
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
export function toProjectEdits(pool: Pool, edits: Edits): ProjectEdits {
  return {
    samples: toSlotEdits(pool, edits, 'sample'),
    wavetables: toSlotEdits(pool, edits, 'wavetable'),
    patterns: edits.patterns,
  }
}

function toSlotEdits(pool: Pool, edits: Edits, kind: AudioKind): SlotEdits {
  return {
    assignments: touchedSlots(edits[kind])
      .map((id) => ({
        id,
        before: slotsOf(pool, kind)[id] ?? null,
        after: pathAt(pool, edits, kind, id) ?? null,
      }))
      .filter(({ before, after }) => before !== after),
    moves: Object.entries(edits[kind].at).map(([slot, origin]) => [
      origin,
      Number(slot),
    ]),
  }
}

// List every slot that differs from the saved project, one entry per edit.
export function listChanges(pool: Pool, edits: Edits): Change[] {
  return [
    ...listSlotChanges(pool, edits, 'sample'),
    ...listSlotChanges(pool, edits, 'wavetable'),
  ]
}

function listSlotChanges(pool: Pool, edits: Edits, kind: AudioKind) {
  const { at, files } = edits[kind]
  const slots = slotsOf(pool, kind)
  const changes: Change[] = []

  for (const [key, origin] of Object.entries(at)) {
    const slot = Number(key)
    const after = pathAt(pool, edits, kind, slot)
    const other = pathAt(pool, edits, kind, origin)
    const isSwap =
      at[origin] === slot && slots[slot] !== undefined && other !== undefined

    // Show a swap once. Added files and emptied slots have no move of
    // their own.
    if (!slots[origin] || after === undefined || (isSwap && slot > origin)) {
      continue
    }

    const hits = groupHits(
      usageOf(pool, kind),
      isSwap ? [origin, slot] : [origin],
    )
    changes.push({
      key: `${kind}-move-${slot}`,
      kind,
      slot,
      type: isSwap ? 'swap' : 'move',
      from: origin,
      before: isSwap ? other : undefined,
      after,
      impact: hits.length
        ? `${countTracks(hits)} ${hasOneTrack(hits) ? 'follows' : 'follow'}. Nothing sounds different.`
        : 'No patterns point here.',
      revert: (current) => exchangeSlots(current, pool, kind, slot, origin),
    })
  }

  for (const [key, file] of Object.entries(files)) {
    const origin = Number(key)
    const slot = holderOf(edits[kind], origin)
    const before = slots[origin]
    changes.push({
      key: `${kind}-file-${origin}`,
      kind,
      slot: file === null ? origin : slot,
      type: file === null ? 'clear' : before ? 'replace' : 'add',
      before,
      after: file ?? undefined,
      impact: describeImpact(pool, edits, kind, slot),
      revert: (current) =>
        assignSlot(
          current,
          pool,
          kind,
          holderOf(current[kind], origin),
          before ?? null,
        ),
    })
  }

  return changes.sort((a, b) => a.slot - b.slot)
}

// Say what sits in a slot that isn't there in the saved project.
export function describeTag(
  pool: Pool,
  edits: Edits,
  kind: AudioKind,
  slot: number,
) {
  const origin = originOf(edits, kind, slot)
  const saved = slotsOf(pool, kind)[origin]
  const file = edits[kind].files[origin]

  if (pathAt(pool, edits, kind, slot) === undefined) {
    return file === null && slot === origin ? 'cleared' : ''
  }

  const moved =
    saved && slot !== origin ? `from ${formatSlot(kind, origin)}` : ''
  const changed = file ? (saved ? 'edited' : 'added') : ''

  return [moved, changed].filter(Boolean).join(' · ')
}

// Describe what choosing another file for this slot does.
export function describeImpact(
  pool: Pool,
  edits: Edits,
  kind: AudioKind,
  slot: number,
) {
  const origin = originOf(edits, kind, slot)
  const direct = groupHits(usageOf(pool, kind), [origin])

  if (!slotsOf(pool, kind)[origin]) {
    if (direct.length) {
      const verb = hasOneTrack(direct) ? 'points' : 'point'

      return `${countTracks(direct)} already ${verb} here and will start playing it.`
    }
  } else if (direct.length) {
    return `Changes ${countTracks(direct)}.`
  } else {
    const { hits } = fileAssignments(pool, kind)(origin)

    if (hits.length) {
      const sources = describeSources(kind, hits)

      return `Patterns use the original through ${sources}, so they won’t change.`
    }
  }

  return pool.usage.limitations.length
    ? `No patterns found for ${formatSlot(kind, slot)}, but usage is incomplete.`
    : 'No patterns use this slot.'
}

// Preview a move or swap, using the pool with every edit so far applied.
export function describeExchange(
  pool: Pool,
  kind: AudioKind,
  from: number,
  to: number,
) {
  const files = slotsOf(pool, kind)
  const slots = [
    [from, to],
    [to, from],
  ]
  const legs = slots.flatMap(([start, end]) =>
    files[start]
      ? [
          {
            name: fileName(files[start]),
            route: `${formatSlot(kind, start)} → ${formatSlot(kind, end)}`,
          },
        ]
      : [],
  )
  const effects = slots.flatMap(([start, end]) => {
    const hits = groupHits(usageOf(pool, kind), [start])

    if (!hits.length) {
      return []
    }

    const one = hasOneTrack(hits)

    return files[start]
      ? `${countTracks(hits)} ${one ? 'follows' : 'follow'} it to ${formatSlot(kind, end)}.`
      : `${countTracks(hits)} ${one ? 'points' : 'point'} to empty ${formatSlot(kind, start)} and will stay silent.`
  })
  const unused = `No patterns point to ${legs.length > 1 ? 'either' : 'this'} ${kind}.`

  return {
    legs,
    effects: effects.length ? effects : [unused],
  }
}

// Clearing leaves pattern references alone, so only allow it where no
// pattern would go silent. Return the reason when it isn't allowed.
export function getClearDisabledReason(
  pool: Pool,
  kind: AudioKind,
  slot: number,
) {
  const direct = groupHits(usageOf(pool, kind), [slot])

  if (direct.length) {
    const verb = hasOneTrack(direct) ? 'plays' : 'play'

    return `${countTracks(direct)} ${verb} this slot, so it can’t be cleared`
  }

  return pool.usage.limitations.length
    ? 'Usage is incomplete, so this slot can’t be cleared safely'
    : undefined
}

// Say how a slot differs from the saved project, with a way back.
export function listNotes(
  pool: Pool,
  edits: Edits,
  kind: AudioKind,
  slot: number,
): Note[] {
  const slots = slotsOf(pool, kind)
  const origin = originOf(edits, kind, slot)
  const saved = slots[origin]
  const isEmpty = pathAt(pool, edits, kind, slot) === undefined
  const notes: Note[] = []

  if (isEmpty && slot !== origin) {
    return notes
  }

  if (saved && slot !== origin) {
    const isSwap =
      edits[kind].at[origin] === slot &&
      slots[slot] !== undefined &&
      pathAt(pool, edits, kind, origin) !== undefined
    notes.push({
      text: `${isSwap ? 'Swapped with' : 'Moved from'} ${formatSlot(kind, origin)}`,
      label: 'Revert move',
      goTo: origin,
      revert: (current) => exchangeSlots(current, pool, kind, slot, origin),
    })
  }

  if (hasNewFile(edits, kind, slot)) {
    notes.push({
      text: saved ? `Was ${displayCardPath(saved)}` : 'Added to an empty slot',
      label: `Revert ${kind}`,
      revert: (current) => assignSlot(current, pool, kind, slot, saved ?? null),
    })
  }

  return notes
}

export function describeSources(kind: AudioKind, ids: number[]) {
  if (kind === 'wavetable') {
    return 'other wavetable slots'
  }

  const internal = ids.some((id) => id >= 1024)
  const slots = ids.some((id) => id < 1024)

  if (internal && slots) {
    return 'other slots and internal IDs'
  }

  return internal ? 'internal IDs' : 'other slots'
}

type Hits = ReturnType<typeof groupHits>

// A Wavefinder track can point to a slot from both of its oscillators.
function trackCount(hits: Hits) {
  return hits.reduce((sum, [, tracks]) => {
    const names = [...tracks.keys()].map((label) => label.split(' · ')[0])

    return sum + new Set(names).size
  }, 0)
}

function hasOneTrack(hits: Hits) {
  return trackCount(hits) === 1
}

function countTracks(hits: Hits) {
  const patterns = hits.map(([pattern]) => pattern).join(', ')

  return `${trackCount(hits)} ${hasOneTrack(hits) ? 'track' : 'tracks'} in ${patterns}`
}

function isSameFile(a?: string | null, b?: string | null) {
  return (a ? cardPath(a) : '') === (b ? cardPath(b) : '')
}
