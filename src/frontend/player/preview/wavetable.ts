// Wavetable rules from the Tonverk manual, section 5.2.5.
const waveSizes = [32, 64, 128, 256, 512, 1024, 2048, 4096]
const defaultWaveSize = 2048
const maxWaves = 64

export type Wavetable = {
  // Every wave, one after another.
  samples: Float32Array
  waveSize: number
  count: number
}

// A name ending in _wt512 or _wt512r sets the samples per wave.
export function getWaveSize(path: string) {
  const suffix = /_wt(\d+)r?\.[^.]+$/i.exec(path)
  const size = Number(suffix?.[1])

  return waveSizes.includes(size) ? size : defaultWaveSize
}

// Returns undefined when the file is shorter than one wave.
export function createWavetable(
  channels: Float32Array[],
  waveSize: number,
): Wavetable | undefined {
  const mono = mixToMono(channels)
  const available = Math.floor(mono.length / waveSize)

  if (!available) {
    return undefined
  }

  const count = Math.min(maxWaves, available)
  const samples = new Float32Array(count * waveSize)

  // Tonverk picks evenly spaced waves from a longer file.
  for (let wave = 0; wave < count; wave++) {
    const picked =
      count === 1 ? 0 : Math.round((wave * (available - 1)) / (count - 1))
    const start = picked * waveSize
    samples.set(mono.subarray(start, start + waveSize), wave * waveSize)
  }

  return {
    samples,
    waveSize,
    count,
  }
}

function mixToMono(channels: Float32Array[]) {
  if (channels.length === 1) {
    return channels[0]
  }

  return channels[0].map(
    (_, index) =>
      channels.reduce((sum, channel) => sum + channel[index], 0) /
      channels.length,
  )
}

// A fractional position blends the two neighboring waves.
export function interpolateWave(
  { samples, waveSize, count }: Wavetable,
  position: number,
) {
  const left = Math.floor(position)
  const right = Math.min(count - 1, left + 1)
  const blend = position - left
  const first = samples.subarray(left * waveSize, (left + 1) * waveSize)
  const second = samples.subarray(right * waveSize, (right + 1) * waveSize)

  return first.map((value, index) => value + (second[index] - value) * blend)
}

// A spot runs from 0 to 1, so tables of any length can share it. Rounding keeps
// whole waves whole for stepping.
export function spotToPosition(spot: number, count: number) {
  return Math.round(spot * (count - 1) * 1e6) / 1e6
}

export function positionToSpot(position: number, count: number) {
  return count < 2 ? 0 : Math.min(1, Math.max(0, position / (count - 1)))
}
