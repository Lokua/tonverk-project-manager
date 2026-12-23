import type { PatternEdit } from './patternEdits'
import {
  type Patterns,
  type Place,
  countTrigs,
  nameOf,
  patternLabel,
  placeLabel,
  trackKind,
  trackState,
} from './patterns'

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
