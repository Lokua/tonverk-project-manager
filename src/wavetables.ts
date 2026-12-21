import type { Pool } from './banks'

export const waveFilters = ['All', 'Used', 'Unused', 'Missing'] as const
export type WaveFilter = (typeof waveFilters)[number]

export function wavetableRows(pool: Pool) {
  const used: number[] = []
  const unused: number[] = []
  const missing = new Set(pool.missingWavetables)
  const all = Array.from({ length: 128 }, (_, id) => id)
  const usedFiles = new Set(
    Object.keys(pool.usage.wavetables).map(
      (key) => pool.wavetables[Number(key)],
    ),
  )
  const status = all.map((id) => {
    const assigned = pool.usage.wavetables[id]?.length > 0

    if (!pool.wavetables[id]) {
      if (assigned) {
        missing.add(id)
        used.push(id)
        return 'Used · Empty'
      }

      return ''
    }

    const inactive = pool.usage.limitations.length ? 'Unconfirmed' : 'Unused'
    const label = assigned ? 'Used' : inactive

    if (assigned) {
      used.push(id)
    } else {
      unused.push(id)
    }

    if (missing.has(id)) {
      return `${label} · Missing`
    }

    return !assigned && usedFiles.has(pool.wavetables[id])
      ? `${label} · File used elsewhere`
      : label
  })

  return {
    All: all,
    Used: used,
    Unused: unused,
    Missing: all.filter((id) => missing.has(id)),
    status,
  }
}
