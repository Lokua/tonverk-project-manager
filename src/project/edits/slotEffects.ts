import { fileName } from '../cardFiles'
import { type AudioKind, type Pools, formatSlot } from '../pools'
import { fileAssignments, groupHits } from '../usage'
import { type Edits, originOf, pathAt, slotsOf, usageOf } from './edits'

// Say what sits in a slot that isn't there in the saved project.
export function describeTag(
  pools: Pools,
  edits: Edits,
  kind: AudioKind,
  slot: number,
) {
  const origin = originOf(edits, kind, slot)
  const saved = slotsOf(pools, kind)[origin]
  const file = edits[kind].files[origin]

  if (pathAt(pools, edits, kind, slot) === undefined) {
    return file === null && slot === origin ? 'cleared' : ''
  }

  const moved =
    saved && slot !== origin ? `from ${formatSlot(kind, origin)}` : ''
  const changed = file ? (saved ? 'edited' : 'added') : ''

  return [moved, changed].filter(Boolean).join(' · ')
}

// Describe what choosing another file for this slot does.
export function describeImpact(
  pools: Pools,
  edits: Edits,
  kind: AudioKind,
  slot: number,
) {
  const origin = originOf(edits, kind, slot)
  const direct = groupHits(usageOf(pools, kind), [origin])

  if (!slotsOf(pools, kind)[origin]) {
    if (direct.length) {
      const verb = hasOneTrack(direct) ? 'points' : 'point'

      return `${countTracks(direct)} already ${verb} here and will start playing it.`
    }
  } else if (direct.length) {
    return `Changes ${countTracks(direct)}.`
  } else {
    const { hits } = fileAssignments(pools, kind)(origin)

    if (hits.length) {
      const sources = describeSources(kind, hits)

      return `Patterns use the original through ${sources}, so they won’t change.`
    }
  }

  return pools.usage.limitations.length
    ? `No patterns found for ${formatSlot(kind, slot)}, but usage is incomplete.`
    : 'No patterns use this slot.'
}

// Preview a move or swap, using the pool with every edit so far applied.
export function describeExchange(
  pools: Pools,
  kind: AudioKind,
  from: number,
  to: number,
) {
  const files = slotsOf(pools, kind)
  const slots = [
    [from, to],
    [to, from],
  ]
  const legs = slots.flatMap(([start, end]) =>
    files[start]
      ? [
          {
            name: fileName(files[start]),
            route: `${formatSlot(kind, start)} → ${formatSlot(kind, end)}`,
          },
        ]
      : [],
  )
  const effects = slots.flatMap(([start, end]) => {
    const hits = groupHits(usageOf(pools, kind), [start])

    if (!hits.length) {
      return []
    }

    const one = hasOneTrack(hits)

    return files[start]
      ? `${countTracks(hits)} ${one ? 'follows' : 'follow'} it to ${formatSlot(kind, end)}.`
      : `${countTracks(hits)} ${one ? 'points' : 'point'} to empty ${formatSlot(kind, start)} and will stay silent.`
  })
  const unused = `No patterns point to ${legs.length > 1 ? 'either' : 'this'} ${kind}.`

  return {
    legs,
    effects: effects.length ? effects : [unused],
  }
}

// Clearing leaves pattern references alone, so only allow it where no
// pattern would go silent. Return the reason when it isn't allowed.
export function getClearDisabledReason(
  pools: Pools,
  kind: AudioKind,
  slot: number,
) {
  const direct = groupHits(usageOf(pools, kind), [slot])

  if (direct.length) {
    const verb = hasOneTrack(direct) ? 'plays' : 'play'

    return `${countTracks(direct)} ${verb} this slot, so it can’t be cleared`
  }

  return pools.usage.limitations.length
    ? 'Usage is incomplete, so this slot can’t be cleared safely'
    : undefined
}

export function describeSources(kind: AudioKind, ids: number[]) {
  if (kind === 'wavetable') {
    return 'other wavetable slots'
  }

  const internal = ids.some((id) => id >= 1024)
  const slots = ids.some((id) => id < 1024)

  if (internal && slots) {
    return 'other slots and internal IDs'
  }

  return internal ? 'internal IDs' : 'other slots'
}

type Hits = ReturnType<typeof groupHits>

// A Wavefinder track can point to a slot from both of its oscillators.
function trackCount(hits: Hits) {
  return hits.reduce((sum, [, tracks]) => {
    const names = [...tracks.keys()].map((label) => label.split(' · ')[0])

    return sum + new Set(names).size
  }, 0)
}

export function hasOneTrack(hits: Hits) {
  return trackCount(hits) === 1
}

export function countTracks(hits: Hits) {
  const patterns = hits.map(([pattern]) => pattern).join(', ')

  return `${trackCount(hits)} ${hasOneTrack(hits) ? 'track' : 'tracks'} in ${patterns}`
}
