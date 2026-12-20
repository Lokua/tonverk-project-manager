export type Samples = Record<number, string>

export type Pool = {
  slots: Samples
  internal: Samples
}

const width = 128

export function getBanks(slots: Samples) {
  return Array.from('ABCDEFGH', (name, index) => {
    const start = Math.max(1, index * width)
    const end = (index + 1) * width
    const ids = Array.from(
      { length: end - start },
      (_, offset) => start + offset,
    )

    return {
      name,
      ids,
      used: ids.filter((id) => slots[id]).length,
    }
  })
}
