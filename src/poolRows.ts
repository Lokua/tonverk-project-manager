import type { AudioKind, Pool } from './banks'
import { fileAssignments } from './usage'

export const filters = ['All', 'Used', 'Unused', 'Missing', 'Empty'] as const
export type Filter = (typeof filters)[number]

export function poolRows(pool: Pool, kind: AudioKind, ids: number[]) {
  const wave = kind === 'wavetable'
  const assignment = fileAssignments(pool, kind)
  const missing = new Set(wave ? pool.missingWavetables : pool.missingSamples)
  const used: number[] = []
  const unused: number[] = []
  const status: Record<number, string> = {}
  const indicator: Record<
    number,
    'missing' | 'indirect' | 'used' | 'unused' | undefined
  > = {}
  const partial = pool.usage.limitations.length > 0

  for (const id of ids) {
    const { path, direct, hits } = assignment(id)
    const assigned = hits.length > 0

    if (!path && !assigned) {
      continue
    }

    if (assigned) {
      used.push(id)
    } else {
      unused.push(id)
    }

    if (!path) {
      missing.add(id)
    }

    const inactive = partial ? 'Unconfirmed' : 'Unused'
    const label = direct ? 'Used' : assigned ? 'Used indirectly' : inactive
    const suffix = !path ? ' · Empty' : missing.has(id) ? ' · Missing' : ''
    status[id] = label + suffix

    if (missing.has(id)) {
      indicator[id] = 'missing'
    } else if (assigned) {
      indicator[id] = direct ? 'used' : 'indirect'
    } else if (!partial) {
      indicator[id] = 'unused'
    }
  }

  return {
    All: ids,
    Used: used,
    Unused: unused,
    Missing: ids.filter((id) => missing.has(id)),
    // Slot 0 always means Off.
    Empty: ids.filter((id) => id !== 0 && !assignment(id).path),
    status,
    indicator,
  }
}
