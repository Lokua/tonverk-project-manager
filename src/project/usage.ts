import type { AudioKind, Hit, Pools } from './pools'

// Resolve the selected project's pool by full card path. A Subtracks hit
// can name an internal ID even when the visible bank slot has no direct hits.
export function fileAssignments(pools: Pools, kind: AudioKind) {
  const wave = kind === 'wavetable'
  const usage = wave ? pools.usage.wavetables : pools.usage.bySlot
  const files = wave
    ? pools.wavetables
    : {
        ...pools.slots,
        ...pools.internal,
      }
  const byPath = new Map<string, number[]>()

  for (const [key, name] of Object.entries(files)) {
    const path = cardPath(name)
    const ids = byPath.get(path) ?? []
    ids.push(Number(key))
    byPath.set(path, ids)
  }

  return (id: number) => {
    const path = files[id]
    const ids = path ? (byPath.get(cardPath(path)) ?? [id]) : [id]
    const hits = ids.filter((other) => usage[other]?.length)

    return {
      path,
      ids,
      hits,
      direct: hits.includes(id),
    }
  }
}

export function assignedIds(pools: Pools, kind: AudioKind, path: string) {
  const files =
    kind === 'wavetable'
      ? pools.wavetables
      : {
          ...pools.slots,
          ...pools.internal,
        }

  return Object.entries(files)
    .filter(([, name]) => cardPath(name) === cardPath(path))
    .map(([id]) => Number(id))
}

export function groupUsage(
  pools: Pools,
  selected: number,
  kind: AudioKind = 'sample',
) {
  const { hits } = fileAssignments(pools, kind)(selected)
  const usage =
    kind === 'wavetable' ? pools.usage.wavetables : pools.usage.bySlot

  return groupHits(usage, hits)
}

export function groupHits(usage: Record<number, Hit[]>, assignments: number[]) {
  const patterns = new Map<string, Map<string, Set<number>>>()

  for (const id of assignments) {
    for (const hit of usage[id] ?? []) {
      const tracks = patterns.get(hit.pattern) ?? new Map<string, Set<number>>()
      const track = trackLabel(hit)
      const ids = tracks.get(track) ?? new Set<number>()
      ids.add(id)
      tracks.set(track, ids)
      patterns.set(hit.pattern, tracks)
    }
  }

  return [...patterns].sort(([a], [b]) =>
    a.localeCompare(b, 'en', {
      numeric: true,
    }),
  )
}

export function cardPath(path: string) {
  return path.replace(/^\/mnt\/sdcard\//, '')
}

export function displayCardPath(path: string) {
  const relative = cardPath(path)

  return relative.startsWith('/') ? relative : `/${relative}`
}

function trackLabel({ track, machine, subtrack, oscillator }: Hit) {
  const label = `${track} · ${machine}`

  if (oscillator) {
    return `${label} · Osc ${oscillator}`
  }

  return subtrack ? `${label} ${subtrack}` : label
}
