import styled from '@emotion/styled'

import { type AudioKind, type Pool, slotLabel } from './banks'
import type { ReferenceIndex } from './bridge'
import { cardPath, displayCardPath, fileAssignments, groupHits } from './usage'

const Sidebar = styled.aside`
  width: clamp(218px, 26vw, 330px);
  padding: 12px;
  overflow: auto;
  font-size: 11px;
  line-height: 1.45;
  background: var(--bg-controls);
  border: 1px solid var(--border-color);

  header,
  section > div {
    display: flex;
    justify-content: space-between;
    gap: 6px;
  }

  h2,
  h3,
  p {
    margin: 0 0 8px;
  }

  h3,
  summary {
    font-size: inherit;
    font-weight: bold;
  }

  details,
  section {
    padding: 7px 0;
    border-top: 1px solid var(--border-color);
  }

  summary {
    cursor: pointer;

    small {
      margin-left: 6px;
    }
  }

  details[open] summary {
    margin-bottom: 8px;
  }

  span {
    color: var(--accent);
  }

  section span {
    max-width: 46%;
    text-align: right;
  }

  [data-indirect='true'] {
    font-weight: bold;
    color: var(--usage-indirect);
  }

  @media (max-width: 790px) and (max-height: 569px) {
    width: 44%;
    padding: 8px;
  }

  @media (max-width: 790px) and (min-height: 570px) {
    width: 100%;
    max-height: min(145px, 45%);
  }
`

type Props = {
  project: string
  references?: ReferenceIndex
  kind: AudioKind
  pool: Pool
  id: number
}

export default function Details({
  pool,
  project,
  id,
  kind,
  references,
}: Props) {
  const wave = kind === 'wavetable'
  const label = wave ? 'Wavetable' : 'Sample'
  const selected = formatId(kind, id)
  const { path, ids, hits, direct } = fileAssignments(pool, kind)(id)
  const indirect = !direct && hits.length > 0
  const projects = path ? (references?.files[cardPath(path)] ?? []) : []
  const current = projects.find((entry) => entry.project === project)
  const otherIds = wave ? current?.samples : current?.wavetables
  const others = projects.filter((entry) => entry.project !== project)
  const skipped = Object.entries(references?.skipped ?? {})

  return (
    <Sidebar aria-label={`${label} details`} tabIndex={0}>
      <header>
        <h2>{label} Details</h2>
        <small>{selected}</small>
      </header>
      <p>{path ? displayCardPath(path) : 'No file assigned'}</p>
      <details open>
        <summary title={project}>
          {projectName(project)} <small>Current</small>
        </summary>
        {indirect && (
          <p>
            <b data-indirect="true">Used indirectly</b> · No direct pattern hits
            on {selected}.
          </p>
        )}
        <ProjectPatterns kind={kind} ids={ids} usage={pool.usage} />
        {otherIds && otherIds.length > 0 && (
          <ProjectPatterns
            kind={wave ? 'sample' : 'wavetable'}
            ids={otherIds}
            usage={pool.usage}
          />
        )}
      </details>
      {path && !references && <p role="status">Checking other projects…</p>}
      {others.map(({ project: name, samples, wavetables }) => (
        <details key={name}>
          <summary title={name}>{projectName(name)}</summary>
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
    </Sidebar>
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
  const wave = kind === 'wavetable'
  const slots = wave ? ids : ids.filter((id) => id < 1024)
  const internal = wave ? [] : ids.filter((id) => id >= 1024)
  const hits = wave ? usage?.wavetables : usage?.bySlot
  const groups = hits ? groupHits(hits, ids) : []
  const format = (id: number) => formatId(kind, id)

  return (
    <>
      {slots.length > 0 && (
        <p>
          {wave ? 'Wavetables' : 'Slots'}{' '}
          <span>{slots.map(format).join(', ')}</span>
        </p>
      )}
      {internal.length > 0 && (
        <p>
          Internal IDs <span>{internal.join(', ')}</span>
        </p>
      )}
      {usage?.limitations.map((reason) => (
        <p role="alert" key={reason}>
          {reason}
        </p>
      ))}
      {usage && <h3>Patterns ({groups.length})</h3>}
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

function formatId(kind: AudioKind, id: number) {
  return kind === 'wavetable' ? `WT ${id}` : slotLabel(id)
}
