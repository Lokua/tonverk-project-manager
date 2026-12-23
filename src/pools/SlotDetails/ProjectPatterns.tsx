import { type AudioKind, type Pools, formatSlot } from '../../project/pools'
import { groupHits } from '../../project/usage'

type Props = {
  kind: AudioKind
  ids: number[]
  usage?: Pools['usage']
}

export default function ProjectPatterns({ kind, ids, usage }: Props) {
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
