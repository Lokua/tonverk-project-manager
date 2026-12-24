import styled from '@emotion/styled'
import { useState } from 'react'

import {
  type Part,
  type PatternEdit,
  type Patterns,
  type Spot,
  describePatternEffects,
  nameOf,
  patternLabel,
  placeLabel,
  trackKind,
} from '../project/patterns'
import Button, { PrimaryButton } from '../shared/Button'
import Pane from '../shared/Pane'
import PaneBody from '../shared/PaneBody'

const Choices = styled.div`
  display: grid;
  gap: 4px;
  margin-bottom: 12px;

  > button {
    display: grid;
    gap: 4px;
    justify-content: stretch;
    height: auto;
    padding: 8px 10px;
    line-height: 1.4;
    text-align: left;
    white-space: normal;
  }
`

const patternChoices: [Part, string, string][] = [
  [
    'all',
    'Whole pattern',
    'Trigs, locks, sounds, name and settings. The slot becomes empty.',
  ],
  ['sequence', 'Sequence only', 'Trigs and locks go. Sounds and effects stay.'],
  ['sound', 'Kit only', 'Sounds and effects reset. Trigs and locks stay.'],
]

const trackChoices: [Part, string, string][] = [
  ['all', 'Whole track', 'Trigs, locks and sound.'],
  ['sequence', 'Sequence only', 'Trigs and locks go. The sound stays.'],
  ['sound', 'Sound only', 'The sound resets. Trigs and locks stay.'],
]

type Props = {
  state: Patterns
  selected: Spot
  busy: boolean
  onClear: (edit: PatternEdit) => void
  onCancel: () => void
}

export default function PatternClearPanel({
  state,
  selected,
  busy,
  onClear,
  onCancel,
}: Props) {
  const [what, setWhat] = useState<Part>('all')
  const { track } = selected
  const pattern = state.patterns[selected.pattern]
  const choices = track === null ? patternChoices : trackChoices
  const edit: PatternEdit = {
    type: 'clear',
    ...selected,
    what,
  }

  return (
    <Pane aria-label="Clear">
      <header>
        <h2>
          Clear{' '}
          <b>
            {track === null
              ? patternLabel(selected.pattern)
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
        <Choices>
          {choices.map(([part, name, text]) => (
            <Button
              key={part}
              type="button"
              aria-pressed={what === part}
              onClick={() => {
                setWhat(part)
              }}
            >
              <b>{name}</b>
              <span>{text}</span>
            </Button>
          ))}
        </Choices>
        {describePatternEffects(state, edit).map((effect) => (
          <p key={effect}>{effect}</p>
        ))}
      </PaneBody>
      <footer>
        <PrimaryButton
          type="button"
          disabled={busy}
          onClick={() => {
            onClear(edit)
          }}
        >
          Clear {nameClearedPart(what, track !== null)}
        </PrimaryButton>
      </footer>
    </Pane>
  )
}

function nameClearedPart(what: Part, isTrack: boolean) {
  if (what === 'sequence') {
    return 'sequence'
  }

  if (what === 'sound') {
    return isTrack ? 'sound' : 'kit'
  }

  return isTrack ? 'track' : 'pattern'
}
