import type { Pool } from './banks'
import { poolRows } from './poolRows'

export function wavetableRows(pool: Pool) {
  return poolRows(
    pool,
    'wavetable',
    Array.from({ length: 128 }, (_, id) => id),
  )
}
