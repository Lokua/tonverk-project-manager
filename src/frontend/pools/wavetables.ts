import type { Pools } from '../project/pools'
import { poolRows } from './poolRows'

export const wavetableIds = Array.from({ length: 128 }, (_, id) => id)

export function wavetableRows(pools: Pools) {
  return poolRows(pools, 'wavetable', wavetableIds)
}
