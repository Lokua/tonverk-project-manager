import { useEffect, useEffectEvent } from 'react'

import { holdsCommand, holdsSystemKey } from '../../shared/keyboard'

type Options = {
  ids: number[]
  selected?: number
  onMoveTo: (id: number) => void
}

// Step through the listed rows with the arrow keys, wherever the focus is.
export default function useRowNavigation({ ids, selected, onMoveTo }: Options) {
  const onArrow = useEffectEvent((event: KeyboardEvent) => {
    const down = event.key === 'ArrowDown'

    if (
      (!down && event.key !== 'ArrowUp') ||
      !ids.length ||
      document.querySelector('dialog[open]') ||
      isTextField(event.target) ||
      event.defaultPrevented ||
      event.isComposing ||
      event.shiftKey ||
      event.altKey ||
      holdsSystemKey(event)
    ) {
      return
    }

    event.preventDefault()
    const last = ids.length - 1

    if (holdsCommand(event)) {
      onMoveTo(ids[down ? last : 0])
    } else if (selected === undefined) {
      onMoveTo(ids[down ? 0 : last])
    } else {
      const next = ids.indexOf(selected) + (down ? 1 : -1)
      onMoveTo(ids[Math.max(0, Math.min(last, next))])
    }
  })

  useEffect(function navigateRows() {
    window.addEventListener('keydown', onArrow)

    return () => {
      window.removeEventListener('keydown', onArrow)
    }
  }, [])
}

function isTextField(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.matches(
        'input:not([type=checkbox], [type=range]), select, textarea',
      ))
  )
}
