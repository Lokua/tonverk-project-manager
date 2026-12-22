import { type AudioKind, type Pool, formatSlot } from './banks'
import type { Change as SlotChange } from './edits'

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

export type Part = 'all' | 'sequence' | 'sound'

// The native writer applies the same edits in the same order.
export type PatternEdit =
  | { type: 'move'; from: number; to: number }
  | { type: 'copy'; from: number; to: number }
  | { type: 'clear'; pattern: number; track: number | null; what: Part }
  | { type: 'moveTrack'; from: Place; to: Place }
  | { type: 'rename'; pattern: number; name: string }
  | { type: 'setBpm'; pattern: number; bpm: number }

export type PatternChange = {
  key: string
  slot: string
  text: string
  impact: string
  // Missing while a later edit builds on this one.
  revert?: SlotChange['revert']
}

export const bankSize = 16
export const audioTracks = 8
// Cautious limits, since Tonverk's own aren't documented.
export const nameLength = 16
export const bpmRange = [30, 300]
export const trackIds = Array.from({ length: 16 }, (_, track) => track)

const patternIds = Array.from({ length: 128 }, (_, pattern) => pattern)
const emptyTrack: Track = {
  trigs: 0,
  machine: null,
}
const partNames = {
  all: '',
  sequence: ' sequence',
  sound: ' sound',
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
export function addTrackFiles(saved: Patterns, pool: Pool): Patterns {
  const files = new Map<string, TrackFile[]>()

  function addKind(kind: AudioKind, usage: Pool['usage']['bySlot']) {
    const slots =
      kind === 'wavetable'
        ? pool.wavetables
        : {
            ...pool.internal,
            ...pool.slots,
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

  addKind('sample', pool.usage.bySlot)
  addKind('wavetable', pool.usage.wavetables)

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

// Show the patterns as they will be after saving.
export function applyPatternEdits(saved: Patterns, edits: PatternEdit[]) {
  return edits.reduce(applyPatternEdit, saved)
}

function applyPatternEdit(state: Patterns, edit: PatternEdit): Patterns {
  const patterns = { ...state.patterns }

  switch (edit.type) {
    case 'move': {
      const { from, to } = edit
      setPattern(patterns, to, state.patterns[from])
      setPattern(patterns, from, state.patterns[to])

      return {
        patterns,
        songs: state.songs.map((row) => ({
          ...row,
          pattern: tradeNumbers(row.pattern, from, to),
        })),
      }
    }
    case 'copy':
      setPattern(patterns, edit.to, state.patterns[edit.from])
      break
    case 'clear':
      setPattern(patterns, edit.pattern, clearPattern(state, edit))
      break
    case 'moveTrack':
      moveTrack(patterns, edit.from, edit.to)
      break
    case 'rename':
      patterns[edit.pattern] = {
        ...patterns[edit.pattern],
        name: edit.name,
      }
      break
    case 'setBpm':
      patterns[edit.pattern] = {
        ...patterns[edit.pattern],
        bpm: edit.bpm,
      }
      break
  }

  return {
    ...state,
    patterns,
  }
}

function setPattern(
  patterns: Patterns['patterns'],
  id: number,
  pattern?: Pattern,
) {
  if (pattern) {
    patterns[id] = pattern
  } else {
    delete patterns[id]
  }
}

function tradeNumbers(value: number, a: number, b: number) {
  if (value === a) {
    return b
  }

  return value === b ? a : value
}

function clearPattern(
  { patterns }: Patterns,
  { pattern: id, track, what }: Extract<PatternEdit, { type: 'clear' }>,
) {
  const pattern = patterns[id]
  const isWholePattern = track === null && what === 'all'

  if (isWholePattern || !pattern) {
    return undefined
  }

  const clearsBuses = track === null && what === 'sound'

  return {
    ...pattern,
    sidechains: clearsBuses ? [] : pattern.sidechains,
    mixMayNameTracks: !clearsBuses && pattern.mixMayNameTracks,
    tracks: pattern.tracks.map((current, index) => {
      if (track !== null && track !== index) {
        return current
      }

      return {
        trigs: what === 'sound' ? current.trigs : 0,
        machine: what === 'sequence' ? current.machine : null,
        files: what === 'sequence' ? current.files : undefined,
      }
    }),
  }
}

function moveTrack(patterns: Patterns['patterns'], from: Place, to: Place) {
  const isSwap = from.pattern === to.pattern
  const moving = patterns[from.pattern].tracks[from.track]
  const replaced = patterns[to.pattern].tracks[to.track]

  patterns[from.pattern] = setTrack(
    patterns[from.pattern],
    from.track,
    isSwap ? replaced : emptyTrack,
  )
  patterns[to.pattern] = setTrack(patterns[to.pattern], to.track, moving)

  if (isSwap) {
    const pattern = patterns[from.pattern]
    patterns[from.pattern] = {
      ...pattern,
      sidechains: pattern.sidechains.map((track) =>
        tradeNumbers(track, from.track, to.track),
      ),
    }
  }
}

function setTrack(pattern: Pattern, track: number, next: Track): Pattern {
  return {
    ...pattern,
    tracks: pattern.tracks.map((current, index) =>
      index === track ? next : current,
    ),
  }
}

// Tonverk names use plain characters. Drop anything else.
export function parseName(draft: string) {
  return draft
    .replace(/[^ -~]/g, '')
    .trim()
    .slice(0, nameLength)
}

// Allow only what can lead to a tempo: up to three digits and one decimal.
export function isBpmDraft(draft: string) {
  return /^\d{0,3}([.,]\d?)?$/.test(draft)
}

// Tonverk sets the tempo in steps of 0.1.
export function parseBpm(draft: string) {
  const text = draft.trim().replace(',', '.')
  const bpm = Math.round(Number(text) * 10) / 10
  const [min, max] = bpmRange

  return text && bpm >= min && bpm <= max ? bpm : undefined
}

// Combine an edit with the one right before it where they overlap. Moving
// straight back cancels the move, and a new name replaces the last one.
export function addPatternEdit(
  saved: Patterns,
  edits: PatternEdit[],
  edit: PatternEdit,
) {
  const last = edits.at(-1)
  const earlier = edits.slice(0, -1)

  if (last && isUndoneBy(last, edit)) {
    return earlier
  }

  const isSetting = edit.type === 'rename' || edit.type === 'setBpm'

  if (!isSetting) {
    return [...edits, edit]
  }

  const replacesLast = last?.type === edit.type && last.pattern === edit.pattern
  const kept = replacesLast ? earlier : edits
  const before = applyPatternEdits(saved, kept).patterns[edit.pattern]
  const isUnchanged =
    edit.type === 'rename' ? before.name === edit.name : before.bpm === edit.bpm

  return isUnchanged ? kept : [...kept, edit]
}

function isUndoneBy(last: PatternEdit, edit: PatternEdit) {
  if (last.type === 'move' && edit.type === 'move') {
    return last.from === edit.to && last.to === edit.from
  }

  return (
    last.type === 'moveTrack' &&
    edit.type === 'moveTrack' &&
    last.from.pattern === last.to.pattern &&
    placeLabel(last.from) === placeLabel(edit.to) &&
    placeLabel(last.to) === placeLabel(edit.from)
  )
}

// List pattern edits in the order they were made.
export function listPatternChanges(
  saved: Patterns,
  edits: PatternEdit[],
): PatternChange[] {
  let state = saved

  return edits.map((edit, index) => {
    const before = state
    state = applyPatternEdit(state, edit)
    const touched = touchedPatterns(edit)
    const isBuiltOn = edits
      .slice(index + 1)
      .some((later) =>
        touchedPatterns(later).some((pattern) => touched.includes(pattern)),
      )

    return {
      key: `pattern-${index}`,
      slot: patternLabel(touched[0]),
      text: describePatternEdit(before, edit),
      impact: describePatternEffects(before, edit).join(' '),
      revert: isBuiltOn
        ? undefined
        : (current) => ({
            ...current,
            patterns: current.patterns.filter((_, other) => other !== index),
          }),
    }
  })
}

function touchedPatterns(edit: PatternEdit) {
  switch (edit.type) {
    case 'move':
    case 'copy':
      return [edit.from, edit.to]
    case 'clear':
    case 'rename':
    case 'setBpm':
      return [edit.pattern]
    case 'moveTrack':
      return [edit.from.pattern, edit.to.pattern]
  }
}

function describePatternEdit({ patterns }: Patterns, edit: PatternEdit) {
  switch (edit.type) {
    case 'move': {
      const verb = patterns[edit.to] ? 'Swapped with' : 'Moved to'

      return `${verb} ${patternLabel(edit.to)}.`
    }
    case 'copy':
      return `Copied to ${patternLabel(edit.to)}.`
    case 'clear': {
      const part =
        edit.track === null && edit.what === 'sound'
          ? ' kit'
          : partNames[edit.what]
      const track = edit.track === null ? '' : `T${edit.track + 1}`
      const subject = `${track}${part}`.trim() || 'Pattern'

      return `${subject[0].toUpperCase()}${subject.slice(1)} cleared.`
    }
    case 'moveTrack': {
      const { from, to } = edit
      const isSwap = from.pattern === to.pattern

      return isSwap
        ? `T${from.track + 1} swapped with T${to.track + 1}.`
        : `T${from.track + 1} moved to ${placeLabel(to)}.`
    }
    case 'rename':
      return `Renamed from ${nameOf(patterns[edit.pattern])} to ${edit.name || 'Untitled'}.`
    case 'setBpm':
      return `${patterns[edit.pattern].bpm} BPM → ${edit.bpm} BPM`
  }
}

// Say what an edit does beyond the obvious, given the patterns before it.
export function describePatternEffects(
  state: Patterns,
  edit: PatternEdit,
): string[] {
  switch (edit.type) {
    case 'move':
      return state.songs.length
        ? ['Song rows follow the patterns, so songs play the same.']
        : ['Every pattern keeps sounding the same.']
    case 'copy': {
      const there = state.patterns[edit.to]
      const label = patternLabel(edit.to)

      return there
        ? [
            `${label} ${nameOf(there)} is replaced.`,
            ...describeSongs(state, edit.to, 'will play the copy'),
          ]
        : [`${label} is empty.`]
    }
    case 'clear':
      return describeClear(state, edit)
    case 'moveTrack':
      return describeTrackMove(state, edit.from, edit.to)
    case 'rename':
      return []
    case 'setBpm':
      return state.songs.some((row) => row.pattern === edit.pattern)
        ? ['Songs keep their own tempo.']
        : []
  }
}

function describeClear(
  state: Patterns,
  { pattern, track, what }: Extract<PatternEdit, { type: 'clear' }>,
) {
  const listeners = state.patterns[pattern]?.sidechains ?? []
  const losesSource =
    track !== null && what !== 'sequence' && listeners.includes(track)

  return [
    'Samples stay in the pool, even if nothing else uses them.',
    ...describeSongs(state, pattern, 'will change too'),
    ...(losesSource
      ? ['A bus compressor listens to this track and will hear nothing.']
      : []),
  ]
}

function describeTrackMove({ patterns }: Patterns, from: Place, to: Place) {
  const source = patterns[from.pattern]
  const replaced = patterns[to.pattern].tracks[to.track]
  const effects = [
    'The sound, trigs, parameter locks and modulation move together.',
  ]

  if (from.pattern === to.pattern) {
    if (source.mixMayNameTracks) {
      effects.push(
        'If the Mix compressor or an input is set to either track, set it again on Tonverk.',
      )
    }

    return effects
  }

  if (trackState(replaced) !== 'none') {
    const kind = trackKind(to.track, replaced)
    effects.push(
      `${placeLabel(to)} (${kind}, ${countTrigs(replaced.trigs)}) is replaced.`,
    )
  }

  effects.push(`${placeLabel(from)} becomes empty.`)

  if (source.sidechains.includes(from.track)) {
    effects.push(
      `A bus compressor in ${patternLabel(from.pattern)} listens to this track and will hear nothing.`,
    )
  }

  effects.push(
    'Bus and send FX settings stay with each pattern, so the track may sound different.',
  )

  return effects
}

function describeSongs({ songs }: Patterns, pattern: number, effect: string) {
  const numbers = songs
    .filter((row) => row.pattern === pattern)
    .map(({ song }) => song + 1)
  const names = [...new Set(numbers)].join(', ')

  if (!numbers.length) {
    return []
  }

  return [
    `Song ${names} ${numbers.length === 1 ? 'has a row' : `has ${numbers.length} rows`} with this pattern and ${effect}.`,
  ]
}

export function nameOf(pattern: Pattern) {
  return pattern.name || 'Untitled'
}
