import { type Pool, slotLabel } from './banks'
import type { Replacement } from './bridge'
import { cardPath, fileAssignments, groupHits } from './usage'

// Return the same list when the slot already has this file.
export function replaceSlot(
  changes: Replacement[],
  pool: Pool,
  id: number,
  after: string,
) {
  const before = pool.slots[id]
  const previous = changes.find((change) => change.id === id)

  if (!before || cardPath(previous?.after ?? before) === cardPath(after)) {
    return changes
  }

  const others = changes.filter((change) => change.id !== id)

  if (cardPath(after) === cardPath(before)) {
    return others
  }

  return [
    ...others,
    {
      id,
      before,
      after,
    },
  ]
}

// Show the pool as it will be after saving. Replacements come from the card's
// file list, so a replaced slot is never missing.
export function applyChanges(pool: Pool, changes: Replacement[]): Pool {
  if (!changes.length) {
    return pool
  }

  const replaced = new Map(changes.map(({ id, after }) => [id, after]))

  return {
    ...pool,
    slots: {
      ...pool.slots,
      ...Object.fromEntries(replaced),
    },
    missingSamples: pool.missingSamples.filter((id) => !replaced.has(id)),
  }
}

// Describe a replacement using the pool as it was before any edits.
export function describeImpact(pool: Pool, id: number) {
  const direct = groupHits(pool.usage.bySlot, [id])

  if (direct.length) {
    const count = direct.reduce((sum, [, tracks]) => sum + tracks.size, 0)
    const patterns = direct.map(([pattern]) => pattern).join(', ')

    return `Changes ${count} ${count === 1 ? 'track' : 'tracks'} in ${patterns}.`
  }

  const { hits } = fileAssignments(pool, 'sample')(id)

  if (hits.length) {
    const sources = describeSources(hits)

    return `Patterns use the original through ${sources}, so they won’t change.`
  }

  return pool.usage.limitations.length
    ? `No patterns found for ${slotLabel(id)}, but usage is incomplete.`
    : 'No patterns use this slot.'
}

export function describeSources(ids: number[]) {
  const internal = ids.some((id) => id >= 1024)
  const slots = ids.some((id) => id < 1024)

  if (internal && slots) {
    return 'other slots and internal IDs'
  }

  return internal ? 'internal IDs' : 'other slots'
}
