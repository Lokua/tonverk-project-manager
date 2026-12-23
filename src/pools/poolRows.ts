import type { AudioKind, Pools } from '../project/pools'
import { fileAssignments } from '../project/usage'

export const filters = ['All', 'Used', 'Unused', 'Missing', 'Empty'] as const
export type Filter = (typeof filters)[number]

export function poolRows(pools: Pools, kind: AudioKind, ids: number[]) {
  const wave = kind === 'wavetable'
  const assignment = fileAssignments(pools, kind)
  const missing = new Set(wave ? pools.missingWavetables : pools.missingSamples)
  const used: number[] = []
  const unused: number[] = []
  const status: Record<number, string> = {}
  const indicator: Record<
    number,
    'missing' | 'indirect' | 'used' | 'unused' | undefined
  > = {}
  const partial = pools.usage.limitations.length > 0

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
