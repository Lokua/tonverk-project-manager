import {
  type Pattern,
  type Patterns,
  type Place,
  type Track,
  bpmRange,
  emptyTrack,
  nameLength,
  placeLabel,
} from './patterns'

export type Part = 'all' | 'sequence' | 'sound'

// The native writer applies the same edits in the same order.
export type PatternEdit =
  | { type: 'move'; from: number; to: number }
  | { type: 'copy'; from: number; to: number }
  | { type: 'clear'; pattern: number; track: number | null; what: Part }
  | { type: 'moveTrack'; from: Place; to: Place }
  | { type: 'rename'; pattern: number; name: string }
  | { type: 'setBpm'; pattern: number; bpm: number }

// Show the patterns as they will be after saving.
export function applyPatternEdits(saved: Patterns, edits: PatternEdit[]) {
  return edits.reduce(applyPatternEdit, saved)
}

export function applyPatternEdit(state: Patterns, edit: PatternEdit): Patterns {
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
