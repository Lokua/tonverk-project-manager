import { useEffect, useEffectEvent } from 'react'

import { type AudioKind, type Pools, formatSlot } from '../project/pools'
import { fileName } from '../project/cardFiles'
import { describeExchange } from '../project/edits'
import { displayCardPath } from '../project/usage'
import Button from '../shared/Button'
import Pane from '../shared/Pane'
import PaneBody from '../shared/PaneBody'
import Route from '../shared/Route'
import { holdsCommand, holdsSystemKey } from '../shared/keyboard'

type Props = {
  // The project with every edit so far applied.
  pools: Pools
  kind: AudioKind
  id: number
  path: string
  target?: number
  onStep: (direction: 1 | -1, toEnd: boolean) => void
  onMove: (target: number) => void
  onCancel: () => void
}

export default function SlotMovePanel({
  pools,
  kind,
  id,
  path,
  target,
  onStep,
  onMove,
  onCancel,
}: Props) {
  const preview = target ? describeExchange(pools, kind, id, target) : undefined

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const isOnControl =
      event.target instanceof HTMLElement &&
      event.target.closest('aside, header, dialog')

    if (
      document.querySelector('dialog[open]') ||
      event.isComposing ||
      event.shiftKey ||
      event.altKey ||
      holdsSystemKey(event)
    ) {
      return
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      onStep(event.key === 'ArrowDown' ? 1 : -1, holdsCommand(event))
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
      <PaneBody>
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
      </PaneBody>
    </Pane>
  )
}
