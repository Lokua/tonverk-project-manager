import { type AudioKind, type Pools, formatSlot } from '../../project/pools'
import type { ReferenceIndex } from '../../project/bridge'
import { describeSources } from '../../project/edits'
import { assignedIds, cardPath, fileAssignments } from '../../project/usage'
import ProjectPatterns from './ProjectPatterns'

type Props = {
  project: string
  references?: ReferenceIndex
  kind: AudioKind
  pools: Pools
  id: number
  missing: boolean
}

export default function SlotUsage({
  id,
  pools,
  kind,
  project,
  references,
  missing,
}: Props) {
  const wave = kind === 'wavetable'
  const { path, ids, hits, direct } = fileAssignments(pools, kind)(id)
  const otherKind = wave ? 'sample' : 'wavetable'
  const otherIds = path ? assignedIds(pools, otherKind, path) : []
  const projects = path ? (references?.files[cardPath(path)] ?? []) : []
  const others = projects.filter((entry) => entry.project !== project)
  const skipped = Object.entries(references?.skipped ?? {})
  const { bySlot, limitations } = pools.usage
  const usage = wave ? pools.usage.wavetables : bySlot
  const otherUsage = wave ? bySlot : pools.usage.wavetables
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
        <ProjectPatterns kind={kind} ids={ids} usage={pools.usage} />
        {otherIds.length > 0 && (
          <ProjectPatterns
            kind={otherKind}
            ids={otherIds}
            usage={pools.usage}
          />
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

function projectName(path: string) {
  return path.replace(/^User\/Projects\//, '')
}
