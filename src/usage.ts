import type { AudioKind, Hit, Pool } from './banks'

export function groupUsage(
  pool: Pool,
  selected: number,
  kind: AudioKind = 'sample',
) {
  const wave = kind === 'wavetable'
  const usage = wave ? pool.usage.wavetables : pool.usage.bySlot
  const files = wave
    ? pool.wavetables
    : {
        ...pool.slots,
        ...pool.internal,
      }
  const path = files[selected]
  const patterns = new Map<string, Map<string, Set<number>>>()

  const entries = path ? Object.entries(files) : [[String(selected), '']]

  for (const [key, candidate] of entries) {
    if (path && cardPath(candidate) !== cardPath(path)) {
      continue
    }

    const id = Number(key)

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

function cardPath(path: string) {
  return path.replace(/^\/mnt\/sdcard\//, '')
}

function trackLabel({ track, machine, subtrack, oscillator }: Hit) {
  const label = `${track} · ${machine}`

  if (oscillator) {
    return `${label} · Osc ${oscillator}`
  }

  return subtrack ? `${label} ${subtrack}` : label
}
