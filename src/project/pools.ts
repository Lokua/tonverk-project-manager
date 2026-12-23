export type SlotFiles = Record<number, string>

export type AudioKind = 'sample' | 'wavetable'

export type Hit = {
  oscillator?: number
  pattern: string
  track: string
  machine: string
  subtrack: string | null
}

export type Pools = {
  slots: SlotFiles
  internal: SlotFiles
  wavetables: SlotFiles
  missingSamples: number[]
  missingWavetables: number[]
  usage: {
    bySlot: Record<number, Hit[]>
    wavetables: Record<number, Hit[]>
    limitations: string[]
  }
}

const width = 128
const bankNames = 'ABCDEFGH'
const useBankNumbers = true

export function slotNumber(id: number) {
  return useBankNumbers ? id % width : id
}

export function slotLabel(id: number) {
  return id >= width * bankNames.length
    ? `ID ${id}`
    : `${bankNames[Math.floor(id / width)]}${slotNumber(id)}`
}

// Name a slot in either pool.
export function formatSlot(kind: AudioKind, id: number) {
  return kind === 'wavetable' ? `WT ${id}` : slotLabel(id)
}

export function getBanks(slots: SlotFiles) {
  return Array.from(bankNames, (name, index) => {
    const start = index * width
    const ids = Array.from({ length: width }, (_, offset) => start + offset)

    return {
      name,
      ids,
      capacity: index === 0 ? width - 1 : width,
      used: ids.filter((id) => slots[id]).length,
    }
  })
}
