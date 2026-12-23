import { type AudioKind, type Pools, formatSlot } from '../pools'
import { displayCardPath, groupHits } from '../usage'
import {
  type Edits,
  assignSlot,
  exchangeSlots,
  hasNewFile,
  holderOf,
  originOf,
  pathAt,
  slotsOf,
  usageOf,
} from './edits'
import { countTracks, describeImpact, hasOneTrack } from './slotEffects'

export type SlotChange = {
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

export type SlotNote = {
  text: string
  label: string
  // Follow the sample when reverting puts it in another slot.
  goTo?: number
  revert: (edits: Edits) => Edits
}

// List every slot that differs from the saved project, one entry per edit.
export function listChanges(pools: Pools, edits: Edits): SlotChange[] {
  return [
    ...listSlotChanges(pools, edits, 'sample'),
    ...listSlotChanges(pools, edits, 'wavetable'),
  ]
}

function listSlotChanges(pools: Pools, edits: Edits, kind: AudioKind) {
  const { at, files } = edits[kind]
  const slots = slotsOf(pools, kind)
  const changes: SlotChange[] = []

  for (const [key, origin] of Object.entries(at)) {
    const slot = Number(key)
    const after = pathAt(pools, edits, kind, slot)
    const other = pathAt(pools, edits, kind, origin)
    const isSwap =
      at[origin] === slot && slots[slot] !== undefined && other !== undefined

    // Show a swap once. Added files and emptied slots have no move of
    // their own.
    if (!slots[origin] || after === undefined || (isSwap && slot > origin)) {
      continue
    }

    const hits = groupHits(
      usageOf(pools, kind),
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
      revert: (current) => exchangeSlots(current, pools, kind, slot, origin),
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
      impact: describeImpact(pools, edits, kind, slot),
      revert: (current) =>
        assignSlot(
          current,
          pools,
          kind,
          holderOf(current[kind], origin),
          before ?? null,
        ),
    })
  }

  return changes.sort((a, b) => a.slot - b.slot)
}

// Say how a slot differs from the saved project, with a way back.
export function listNotes(
  pools: Pools,
  edits: Edits,
  kind: AudioKind,
  slot: number,
): SlotNote[] {
  const slots = slotsOf(pools, kind)
  const origin = originOf(edits, kind, slot)
  const saved = slots[origin]
  const isEmpty = pathAt(pools, edits, kind, slot) === undefined
  const notes: SlotNote[] = []

  if (isEmpty && slot !== origin) {
    return notes
  }

  if (saved && slot !== origin) {
    const isSwap =
      edits[kind].at[origin] === slot &&
      slots[slot] !== undefined &&
      pathAt(pools, edits, kind, origin) !== undefined
    notes.push({
      text: `${isSwap ? 'Swapped with' : 'Moved from'} ${formatSlot(kind, origin)}`,
      label: 'Revert move',
      goTo: origin,
      revert: (current) => exchangeSlots(current, pools, kind, slot, origin),
    })
  }

  if (hasNewFile(edits, kind, slot)) {
    notes.push({
      text: saved ? `Was ${displayCardPath(saved)}` : 'Added to an empty slot',
      label: `Revert ${kind}`,
      revert: (current) =>
        assignSlot(current, pools, kind, slot, saved ?? null),
    })
  }

  return notes
}
