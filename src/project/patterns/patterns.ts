import { type AudioKind, type Pools, formatSlot } from '../pools'

export type Track = {
  trigs: number
  // Missing while the track has no sound.
  machine: string | null
  // Filled in from the pool by addTrackFiles.
  files?: TrackFile[]
}

export type TrackFile = {
  key: string
  // The slot, or the subtrack for a file in an internal slot.
  label: string
  // Missing when the track points to an empty slot.
  path?: string
}

export type Pattern = {
  name: string
  bpm: number
  steps: number
  tracks: Track[]
  // Tracks that a bus compressor listens to.
  sidechains: number[]
  // The Mix track may name a track in a way the app can't read yet.
  mixMayNameTracks: boolean
}

// Patterns and tracks count from zero. Empty slots have no pattern.
export type Patterns = {
  patterns: Record<number, Pattern>
  songs: { song: number; row: number; pattern: number }[]
}

export type Place = {
  pattern: number
  track: number
}

// A whole pattern, or one of its tracks.
export type Spot = {
  pattern: number
  track: number | null
}

export const bankSize = 16
export const audioTracks = 8
// Cautious limits, since Tonverk's own aren't documented.
export const nameLength = 16
export const bpmRange = [30, 300]
export const trackIds = Array.from({ length: 16 }, (_, track) => track)

const patternIds = Array.from({ length: 128 }, (_, pattern) => pattern)
export const emptyTrack: Track = {
  trigs: 0,
  machine: null,
}

export function patternLabel(pattern: number) {
  const bank = 'ABCDEFGH'[Math.floor(pattern / bankSize)]
  const slot = String((pattern % bankSize) + 1).padStart(2, '0')

  return `${bank}${slot}`
}

export function isSameSpot(a?: Spot, b?: Spot) {
  return Boolean(a && b) && a?.pattern === b?.pattern && a?.track === b?.track
}

export function placeLabel({ pattern, track }: Place) {
  return `${patternLabel(pattern)} T${track + 1}`
}

export function getPatternBanks({ patterns }: Patterns) {
  return Array.from('ABCDEFGH', (name, index) => {
    const ids = patternIds.slice(index * bankSize, (index + 1) * bankSize)

    return {
      name,
      ids,
      capacity: bankSize,
      used: ids.filter((id) => patterns[id]).length,
    }
  })
}

// Bus, send effect and mix tracks have no machine to name.
export function trackKind(track: number, { machine }: Track = emptyTrack) {
  if (track < audioTracks) {
    return machine ?? 'Empty'
  }

  if (track < 12) {
    return `Bus ${track - 7}`
  }

  return track < 15 ? `Send FX ${track - 11}` : 'Mix'
}

export function trackState(track?: Track) {
  if (track?.trigs) {
    return 'trigs'
  }

  return track?.machine ? 'sound' : 'none'
}

export function countTrigs(trigs: number) {
  return trigs === 1 ? '1 trig' : `${trigs} trigs`
}

// List the samples and wavetables each saved track plays. They're part of the
// track, so they follow it through pattern edits.
export function addTrackFiles(saved: Patterns, pools: Pools): Patterns {
  const files = new Map<string, TrackFile[]>()

  function addKind(kind: AudioKind, usage: Pools['usage']['bySlot']) {
    const slots =
      kind === 'wavetable'
        ? pools.wavetables
        : {
            ...pools.internal,
            ...pools.slots,
          }

    for (const [key, hits] of Object.entries(usage)) {
      const id = Number(key)

      for (const { pattern, track, subtrack } of hits) {
        const place = `${pattern.slice(0, 3)} ${track}`
        const label = subtrack ? `Sub ${subtrack}` : formatSlot(kind, id)
        const file = {
          key: `${kind}-${id}-${label}`,
          label,
          path: slots[id],
        }
        const others = files.get(place) ?? []

        // Both oscillators can play the same wavetable.
        if (!others.some((other) => other.key === file.key)) {
          files.set(place, [...others, file])
        }
      }
    }
  }

  addKind('sample', pools.usage.bySlot)
  addKind('wavetable', pools.usage.wavetables)

  const patterns = Object.entries(saved.patterns).map(([id, pattern]) => [
    id,
    {
      ...pattern,
      tracks: pattern.tracks.map((contents, track) => ({
        ...contents,
        files: files
          .get(
            placeLabel({
              pattern: Number(id),
              track,
            }),
          )
          ?.sort(compareLabels),
      })),
    },
  ])

  return {
    ...saved,
    patterns: Object.fromEntries(patterns),
  }
}

function compareLabels(a: TrackFile, b: TrackFile) {
  return a.label.localeCompare(b.label, 'en', {
    numeric: true,
  })
}

export function nameOf(pattern: Pattern) {
  return pattern.name || 'Untitled'
}
