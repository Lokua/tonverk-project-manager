import styled from '@emotion/styled'
import { useEffect, useEffectEvent } from 'react'

import Button from './Button'
import Pane from './Pane'
import { type AudioKind, type Pool, formatSlot } from './banks'
import { fileName } from './cardFiles'
import { describeExchange } from './edits'
import { displayCardPath } from './usage'

const Body = styled.div`
  flex: 1;
  min-height: 0;
  padding: 0 12px 12px;
  overflow: auto;

  > p {
    margin-bottom: 10px;
    overflow-wrap: anywhere;
  }

  strong {
    color: var(--strong-text);
  }
`

const Route = styled.ul`
  display: grid;
  gap: 6px;
  margin: 0 0 12px;
  padding: 10px 0;
  border-block: 1px solid var(--border-color);
  list-style: none;

  > li {
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }

  span {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  b {
    flex: none;
    color: var(--strong-text);
  }
`

type Props = {
  // The project with every edit so far applied.
  pool: Pool
  kind: AudioKind
  id: number
  path: string
  target?: number
  onStep: (direction: 1 | -1, toEnd: boolean) => void
  onMove: (target: number) => void
  onCancel: () => void
}

export default function MovePanel({
  pool,
  kind,
  id,
  path,
  target,
  onStep,
  onMove,
  onCancel,
}: Props) {
  const preview = target ? describeExchange(pool, kind, id, target) : undefined

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const isOnControl =
      event.target instanceof HTMLElement &&
      event.target.closest('aside, header, dialog')

    if (
      document.querySelector('dialog[open]') ||
      event.isComposing ||
      event.shiftKey ||
      event.altKey ||
      event.ctrlKey
    ) {
      return
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      onStep(event.key === 'ArrowDown' ? 1 : -1, event.metaKey)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      onCancel()
    } else if (event.key === 'Enter' && !isOnControl) {
      event.preventDefault()

      if (target && !event.repeat) {
        onMove(target)
      }
    }
  })

  useEffect(function listenForDestination() {
    // Capture keys before the sample list and the player use them.
    window.addEventListener('keydown', onKey, true)

    return () => {
      window.removeEventListener('keydown', onKey, true)
    }
  }, [])

  return (
    <Pane aria-label={`Move ${kind}`}>
      <header>
        <h2 title={displayCardPath(path)}>
          Move <b>{formatSlot(kind, id)}</b> {fileName(path)}
        </h2>
        <Button type="button" title="Cancel (Esc)" onClick={onCancel}>
          Cancel
        </Button>
      </header>
      <Body>
        <p>
          {target === 0
            ? `${formatSlot(kind, 0)} always means Off. Choose another slot.`
            : `Click a destination${kind === 'sample' ? ' in any bank' : ''}. If it’s occupied, the two ${kind}s swap.`}
        </p>
        {preview && (
          <>
            <Route>
              {preview.legs.map(({ name, route }) => (
                <li key={route}>
                  <span>{name}</span>
                  <b>{route}</b>
                </li>
              ))}
            </Route>
            {preview.effects.map((effect) => (
              <p key={effect}>{effect}</p>
            ))}
            <p>
              <strong>Every pattern keeps sounding the same.</strong>
            </p>
          </>
        )}
      </Body>
    </Pane>
  )
}
