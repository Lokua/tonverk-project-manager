import {
  type PatternEdit,
  type Patterns,
  applyPatternEdit,
  describePatternEffects,
  nameOf,
  patternLabel,
  placeLabel,
} from '../patterns'
import type { SlotChange } from './slotChanges'

export type PatternChange = {
  key: string
  slot: string
  text: string
  impact: string
  // Missing while a later edit builds on this one.
  revert?: SlotChange['revert']
}

const partNames = {
  all: '',
  sequence: ' sequence',
  sound: ' sound',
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
