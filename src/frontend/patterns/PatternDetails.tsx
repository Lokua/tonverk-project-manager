import styled from '@emotion/styled'

import { fileName } from '../project/cardFiles'
import {
  type PatternEdit,
  type Patterns,
  type Spot,
  audioTracks,
  bpmRange,
  countTrigs,
  isBpmDraft,
  nameLength,
  nameOf,
  parseBpm,
  parseName,
  patternLabel,
  placeLabel,
  trackKind,
  trackState,
} from '../project/patterns'
import { displayCardPath } from '../project/usage'
import Button from '../shared/Button'
import DraftField from '../shared/DraftField'
import Pane from '../shared/Pane'
import PaneBody from '../shared/PaneBody'

const Actions = styled.div`
  display: flex;
  flex: none;
  gap: 4px;
`

const Settings = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) 72px;
  gap: 8px;
  margin-bottom: 10px;
`

const Tracks = styled.div`
  display: grid;
  border-top: 1px solid var(--border-color);

  > button {
    display: grid;
    grid-template-columns: 30px minmax(0, 1fr) auto;
    justify-content: stretch;
    height: 23px;
    padding: 0 4px;
    background: transparent;
    text-align: left;

    &:hover {
      background: var(--accent-modified-hover);
    }
  }

  b {
    font-weight: normal;
    color: var(--accent);
  }
`

const Files = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;

  &:not(:empty) {
    border-top: 1px solid var(--border-color);
  }

  > li {
    display: grid;
    grid-template-columns: 48px minmax(0, 1fr);
    gap: 6px;
    padding: 5px 4px;
  }

  b {
    font-weight: normal;
    color: var(--accent);
  }

  span {
    overflow-wrap: anywhere;
  }
`

type Props = {
  patterns: Patterns['patterns']
  selected?: Spot
  editable: boolean
  busy: boolean
  onSelect: (spot: Spot) => void
  onEdit: (edit: PatternEdit) => void
  onMove: () => void
  onCopy: () => void
  onClear: () => void
}

export default function PatternDetails({
  patterns,
  selected,
  editable,
  busy,
  onSelect,
  onEdit,
  onMove,
  onCopy,
  onClear,
}: Props) {
  if (!selected) {
    return (
      <Pane aria-label="Details">
        <header>
          <h2>Details</h2>
        </header>
        <PaneBody>
          <p>Select a pattern or one of its tracks on the left.</p>
        </PaneBody>
      </Pane>
    )
  }

  const pattern = patterns[selected.pattern]
  const slot = patternLabel(selected.pattern)

  if (!pattern) {
    return (
      <Pane aria-label="Details">
        <header>
          <h2>
            <b>{slot}</b>
          </h2>
        </header>
        <PaneBody>
          <p>This pattern is empty.</p>
        </PaneBody>
      </Pane>
    )
  }

  const { track } = selected
  const contents = track === null ? undefined : pattern.tracks[track]
  const isBlank = contents && trackState(contents) === 'none'
  const isAudio = track === null || track < audioTracks
  const reason = getMoveDisabledReason()

  function getMoveDisabledReason() {
    if (!isAudio) {
      return 'Only audio tracks can move'
    }

    return isBlank ? 'This track is empty' : undefined
  }

  return (
    <Pane aria-label="Details">
      <header>
        <h2>
          <b>
            {track === null
              ? slot
              : placeLabel({
                  pattern: selected.pattern,
                  track,
                })}
          </b>{' '}
          {track === null ? nameOf(pattern) : trackKind(track, contents)}
        </h2>
        {editable && (
          <Actions>
            <Button
              type="button"
              title={reason ?? 'Move or swap'}
              disabled={busy || Boolean(reason)}
              onClick={onMove}
            >
              Move
            </Button>
            {track === null && (
              <Button type="button" disabled={busy} onClick={onCopy}>
                Copy
              </Button>
            )}
            <Button
              type="button"
              disabled={busy || (isAudio && isBlank)}
              onClick={onClear}
            >
              Clear
            </Button>
          </Actions>
        )}
      </header>
      <PaneBody>
        {contents ? (
          <>
            <p>
              {countTrigs(contents.trigs)} in {slot} {nameOf(pattern)}.
            </p>
            <Files>
              {contents.files?.map(({ key, label, path }) => (
                <li key={key} title={path && displayCardPath(path)}>
                  <b>{label}</b>
                  <span>{path ? fileName(path) : 'Empty slot'}</span>
                </li>
              ))}
            </Files>
          </>
        ) : (
          <>
            {editable && (
              <Settings key={selected.pattern}>
                <DraftField
                  label="Name"
                  value={pattern.name}
                  placeholder="Untitled"
                  maxLength={nameLength}
                  disabled={busy}
                  parse={parseName}
                  onCommit={(name) => {
                    onEdit({
                      type: 'rename',
                      pattern: selected.pattern,
                      name,
                    })
                  }}
                />
                <DraftField
                  label="BPM"
                  value={String(pattern.bpm)}
                  title={`${bpmRange.join(' to ')}, in steps of 0.1`}
                  inputMode="decimal"
                  accepts={isBpmDraft}
                  disabled={busy}
                  parse={(draft) => parseBpm(draft)?.toString()}
                  onCommit={(bpm) => {
                    onEdit({
                      type: 'setBpm',
                      pattern: selected.pattern,
                      bpm: Number(bpm),
                    })
                  }}
                />
              </Settings>
            )}
            <p>
              {!editable && `${pattern.bpm} BPM · `}
              {pattern.steps} steps
            </p>
            <Tracks>
              {pattern.tracks.map((entry, index) => (
                <Button
                  key={index}
                  type="button"
                  onClick={() => {
                    onSelect({
                      pattern: selected.pattern,
                      track: index,
                    })
                  }}
                >
                  <b>T{index + 1}</b>
                  <span>{trackKind(index, entry)}</span>
                  <small>{entry.trigs > 0 && countTrigs(entry.trigs)}</small>
                </Button>
              ))}
            </Tracks>
          </>
        )}
      </PaneBody>
    </Pane>
  )
}
