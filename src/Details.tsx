import styled from '@emotion/styled'

import { type AudioKind, type Pool, slotLabel } from './banks'
import { groupUsage } from './usage'

const Sidebar = styled.aside`
  width: clamp(200px, 24vw, 310px);
  padding: 12px;
  overflow: auto;
  font-size: 11px;
  background: var(--bg-controls);
  border: 1px solid var(--border-color);

  header {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 8px;
  }

  > section {
    padding: 9px 0;
    border-top: 1px solid var(--border-color);

    > div {
      display: flex;
      justify-content: space-between;
      gap: 6px;
      margin-top: 6px;
    }
  }

  span {
    flex: none;
    max-width: 42%;
    color: var(--accent);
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
  kind: AudioKind
  pool: Pool
  id: number
}

export default function Details({ pool, id, kind }: Props) {
  const wave = kind === 'wavetable'
  const label = wave ? 'Wavetable' : 'Sample'
  const format = wave ? (slot: number) => `WT ${slot}` : slotLabel
  const groups = groupUsage(pool, id, kind)
  const shared =
    wave &&
    pool.wavetables[id] &&
    Object.entries(pool.wavetables)
      .filter(
        ([other, path]) => Number(other) !== id && path === pool.wavetables[id],
      )
      .map(([other]) => format(Number(other)))
  const limitations = pool.usage.limitations
  const partial = limitations.length > 0

  return (
    <Sidebar aria-label={`${label} details`} tabIndex={0}>
      <header>
        <h2>{label} Details</h2>
        <small>{format(id)}</small>
      </header>
      <p>
        {wave
          ? (pool.wavetables[id] ?? 'No file assigned')
          : (pool.slots[id] ?? pool.internal[id])}
      </p>
      {shared && shared.length > 0 && <p>Same file in {shared.join(', ')}</p>}
      <h3>Patterns ({groups.length})</h3>
      {limitations.map((reason) => (
        <p role="alert" key={reason}>
          {reason}
        </p>
      ))}
      {!groups.length && (
        <p>No references found{partial ? ' in decoded data' : ''}.</p>
      )}
      {groups.map(([pattern, tracks]) => (
        <section key={pattern}>
          <strong>{pattern}</strong>
          {[...tracks].map(([track, ids]) => (
            <div key={track}>
              <div>{track}</div>
              <span>{[...ids].map(format).join(', ')}</span>
            </div>
          ))}
        </section>
      ))}
    </Sidebar>
  )
}
