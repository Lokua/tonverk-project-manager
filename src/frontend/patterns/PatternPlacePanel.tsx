import {
  type PatternEdit,
  type Patterns,
  type Spot,
  describePatternEffects,
  nameOf,
  patternLabel,
  placeLabel,
  trackKind,
  trackState,
} from '../project/patterns'
import Button from '../shared/Button'
import Pane from '../shared/Pane'
import PaneBody from '../shared/PaneBody'
import Route from '../shared/Route'

type Props = {
  state: Patterns
  selected: Spot
  verb: 'Move' | 'Copy'
  // The edit that picking the current destination makes.
  edit?: PatternEdit
  onCancel: () => void
}

export default function PatternPlacePanel({
  state,
  selected,
  verb,
  edit,
  onCancel,
}: Props) {
  const { patterns } = state
  const { track } = selected
  const pattern = patterns[selected.pattern]
  const slot = patternLabel(selected.pattern)

  return (
    <Pane aria-label={`${verb} ${track === null ? 'pattern' : 'track'}`}>
      <header>
        <h2>
          {verb}{' '}
          <b>
            {track === null
              ? slot
              : placeLabel({
                  pattern: selected.pattern,
                  track,
                })}
          </b>{' '}
          {track === null
            ? nameOf(pattern)
            : trackKind(track, pattern.tracks[track])}
        </h2>
        <Button type="button" title="Cancel (Esc)" onClick={onCancel}>
          Cancel
        </Button>
      </header>
      <PaneBody>
        <p>{describeHint(verb, slot, track !== null)}</p>
        {edit && (
          <>
            <Route>
              {listLegs(patterns, edit).map(({ name, route }) => (
                <li key={route}>
                  <span>{name}</span>
                  <b>{route}</b>
                </li>
              ))}
            </Route>
            {describePatternEffects(state, edit).map((effect) => (
              <p key={effect}>{effect}</p>
            ))}
          </>
        )}
      </PaneBody>
    </Pane>
  )
}

function describeHint(verb: Props['verb'], slot: string, isTrack: boolean) {
  if (isTrack) {
    return `Click an audio track in any pattern. In ${slot}, the two tracks swap. In another pattern, this track replaces the one there.`
  }

  return verb === 'Move'
    ? 'Click a destination in any bank. If it’s occupied, the two patterns swap.'
    : 'Click a destination in any bank. A pattern already there is replaced.'
}

function listLegs(patterns: Patterns['patterns'], edit: PatternEdit) {
  if (edit.type === 'moveTrack') {
    const { from, to } = edit
    const other = patterns[to.pattern].tracks[to.track]
    const isSwap = from.pattern === to.pattern && trackState(other) !== 'none'
    const moving = patterns[from.pattern].tracks[from.track]

    return [
      {
        name: trackKind(from.track, moving),
        route: `${placeLabel(from)} → ${placeLabel(to)}`,
      },
      ...(isSwap
        ? [
            {
              name: trackKind(to.track, other),
              route: `${placeLabel(to)} → ${placeLabel(from)}`,
            },
          ]
        : []),
    ]
  }

  if (edit.type !== 'move' && edit.type !== 'copy') {
    return []
  }

  const { from, to } = edit
  const other = patterns[to]
  const start = patternLabel(from)
  const end = patternLabel(to)

  return [
    {
      name: nameOf(patterns[from]),
      route: `${start} → ${end}`,
    },
    ...(other && edit.type === 'move'
      ? [
          {
            name: nameOf(other),
            route: `${end} → ${start}`,
          },
        ]
      : []),
  ]
}
