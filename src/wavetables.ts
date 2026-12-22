import type { Pool } from './banks'
import { poolRows } from './poolRows'

export const wavetableIds = Array.from({ length: 128 }, (_, id) => id)

export function wavetableRows(pool: Pool) {
  return poolRows(pool, 'wavetable', wavetableIds)
}
