import styled from '@emotion/styled'

import Button from './Button'
import Pane from './Pane'
import { type AudioKind, type Pool, formatSlot } from './banks'
import type { ReferenceIndex } from './bridge'
import { fileName } from './cardFiles'
import { type Note, describeSources } from './edits'
import {
  assignedIds,
  cardPath,
  displayCardPath,
  fileAssignments,
  groupHits,
} from './usage'

const Body = styled.div`
  flex: 1;
  min-height: 0;
  padding: 0 12px 12px;
  overflow: auto;

  &:focus-visible {
    outline: none;
  }

  > h3 {
    margin: 0 0 2px;
    font-size: 12px;
    color: var(--strong-text);
    overflow-wrap: anywhere;
  }

  > p {
    margin-bottom: 10px;
    overflow-wrap: anywhere;
  }

  > [data-tone='missing'] {
    color: var(--usage-missing);
  }

  > [data-tone='indirect'] b {
    color: var(--usage-indirect);
  }

  details {
    padding: 8px 0;
    border-top: 1px solid var(--border-color);
  }

  summary {
    font-weight: bold;
    cursor: pointer;

    small {
      margin-left: 6px;
      font-weight: normal;
    }
  }

  summary b {
    color: var(--accent);
  }

  section strong {
    color: var(--strong-text);
  }

  details p {
    margin-top: 6px;
    overflow-wrap: anywhere;
  }

  details p span,
  section span {
    color: var(--strong-text);
  }

  section {
    margin-top: 8px;
  }

  section > div {
    display: flex;
    justify-content: space-between;
    gap: 6px;
  }

  section span {
    max-width: 46%;
    text-align: right;
  }

  [role='alert'] {
    color: var(--warning);
  }
`

const Actions = styled.div`
  display: flex;
  flex: none;
  gap: 4px;
`

const Original = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
  padding: 4px 2px 4px 9px;
  background: var(--accent-modified);

  span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
`

type Props = {
  project: string
  references?: ReferenceIndex
  kind: AudioKind
  pool: Pool
  id?: number
  missing: boolean
  notes: Note[]
  busy: boolean
  // Shown as the tooltip of a disabled button. The button is enabled without
  // one.
  clearDisabledReason?: string
  moveDisabledReason?: string
  onChoose?: () => void
  onMove: () => void
  onClear: () => void
  onRevert: (note: Note) => void
}

export default function Details({
  id,
  pool,
  kind,
  notes,
  busy,
  clearDisabledReason,
  moveDisabledReason,
  onChoose,
  onMove,
  onClear,
  onRevert,
  ...rest
}: Props) {
  const path =
    id === undefined ? undefined : fileAssignments(pool, kind)(id).path

  return (
    <Pane aria-label="Details">
      <header>
        <h2>
          {id === undefined ? (
            'Nothing selected'
          ) : (
            <b>{formatSlot(kind, id)}</b>
          )}
        </h2>
        {onChoose && !path && (
          <Button type="button" disabled={busy} onClick={onChoose}>
            Add {kind}
          </Button>
        )}
        {onChoose && path && (
          <Actions>
            <Button type="button" disabled={busy} onClick={onChoose}>
              Replace
            </Button>
            <Button
              type="button"
              title={
                moveDisabledReason ?? 'Move to another slot, or swap with one'
              }
              disabled={busy || moveDisabledReason !== undefined}
              onClick={onMove}
            >
              Move
            </Button>
            <Button
              type="button"
              title={
                clearDisabledReason ??
                'Empty this slot. The file stays on the card.'
              }
              disabled={busy || clearDisabledReason !== undefined}
              onClick={onClear}
            >
              Clear
            </Button>
          </Actions>
        )}
      </header>
      <Body tabIndex={0}>
        {id === undefined ? (
          <p>Select a row to see where it’s used.</p>
        ) : (
          <>
            {path && (
              <>
                <h3>{fileName(path)}</h3>
                <p>{displayCardPath(path)}</p>
              </>
            )}
            {notes.map((note) => (
              <Original key={note.label}>
                <span>{note.text}</span>
                <Button
                  type="button"
                  aria-label={note.label}
                  disabled={busy}
                  onClick={() => {
                    onRevert(note)
                  }}
                >
                  Revert
                </Button>
              </Original>
            ))}
            <Usage key={id} id={id} pool={pool} kind={kind} {...rest} />
          </>
        )}
      </Body>
    </Pane>
  )
}

type UsageProps = Pick<
  Props,
  'project' | 'references' | 'kind' | 'pool' | 'missing'
> & {
  id: number
}

function Usage({ id, pool, kind, project, references, missing }: UsageProps) {
  const wave = kind === 'wavetable'
  const { path, ids, hits, direct } = fileAssignments(pool, kind)(id)
  const otherKind = wave ? 'sample' : 'wavetable'
  const otherIds = path ? assignedIds(pool, otherKind, path) : []
  const projects = path ? (references?.files[cardPath(path)] ?? []) : []
  const others = projects.filter((entry) => entry.project !== project)
  const skipped = Object.entries(references?.skipped ?? {})
  const { bySlot, limitations } = pool.usage
  const usage = wave ? pool.usage.wavetables : bySlot
  const otherUsage = wave ? bySlot : pool.usage.wavetables
  const used = hits.length > 0 || otherIds.some((id) => otherUsage[id]?.length)
  const empty = !path && !usage[id]?.length

  if (empty) {
    return (
      <p>
        {id === 0
          ? `${formatSlot(kind, id)} always means Off, so it can’t hold a ${kind}.`
          : 'Nothing is assigned here.'}
      </p>
    )
  }

  return (
    <>
      {path && missing && (
        <p data-tone="missing">This file isn’t on the card.</p>
      )}
      {!direct && hits.length > 0 && (
        <p data-tone="indirect">
          <b>Used indirectly.</b> Patterns play this file through{' '}
          {describeSources(kind, hits)}, not through {formatSlot(kind, id)}.
        </p>
      )}
      {!used && limitations.length === 0 && (
        <p>No patterns in {projectName(project)} use this.</p>
      )}
      <details open>
        <summary title={project}>
          <b>{projectName(project)}</b>
          <small>Current</small>
        </summary>
        <ProjectPatterns kind={kind} ids={ids} usage={pool.usage} />
        {otherIds.length > 0 && (
          <ProjectPatterns kind={otherKind} ids={otherIds} usage={pool.usage} />
        )}
        {limitations.map((reason) => (
          <p role="alert" key={reason}>
            {reason}
          </p>
        ))}
      </details>
      {path && !references && <p role="status">Checking other projects…</p>}
      {others.map(({ project: name, samples, wavetables }) => (
        <details key={name}>
          <summary title={name}>
            <b>{projectName(name)}</b>
          </summary>
          {samples.length > 0 && (
            <ProjectPatterns
              kind="sample"
              ids={samples}
              usage={references?.usage[name]}
            />
          )}
          {wavetables.length > 0 && (
            <ProjectPatterns
              kind="wavetable"
              ids={wavetables}
              usage={references?.usage[name]}
            />
          )}
          {references?.usage[name]?.limitations.map((reason) => (
            <p role="alert" key={reason}>
              {reason}
            </p>
          ))}
        </details>
      ))}
      {skipped.length > 0 && (
        <details>
          <summary>Unchecked projects ({skipped.length})</summary>
          {skipped.map(([name, reason]) => (
            <p key={name}>
              <b>{name}</b> {reason}
            </p>
          ))}
        </details>
      )}
    </>
  )
}

function ProjectPatterns({
  kind,
  ids,
  usage,
}: {
  kind: AudioKind
  ids: number[]
  usage?: Pool['usage']
}) {
  const hits = kind === 'wavetable' ? usage?.wavetables : usage?.bySlot
  const groups = hits ? groupHits(hits, ids) : []
  const format = (id: number) => formatSlot(kind, id)

  return (
    <>
      <p>
        Assigned to <span>{ids.map(format).join(', ')}</span>
      </p>
      {groups.map(([pattern, tracks]) => (
        <section key={pattern}>
          <strong>{pattern}</strong>
          {[...tracks].map(([track, sources]) => (
            <div key={track}>
              <div>{track}</div>
              <span>{[...sources].map(format).join(', ')}</span>
            </div>
          ))}
        </section>
      ))}
    </>
  )
}

function projectName(path: string) {
  return path.replace(/^User\/Projects\//, '')
}
