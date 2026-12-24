import { useRef, useState } from 'react'

// A destination the pointer or the arrow keys are on.
type Target = {
  id: number
  byKey: boolean
}

type Options = {
  ids: number[]
  // The slot being moved, once a move starts.
  selected?: number
  canMove: boolean
}

// Track a move from picking up the selected slot to choosing where it goes.
export default function useSlotMove({ ids, selected, canMove }: Options) {
  const [moving, setMoving] = useState(false)
  const [target, setTarget] = useState<Target>()
  const pointer = useRef('')

  const isMoving = moving && canMove
  const highlighted = isMoving ? (target?.id ?? selected) : selected

  function start() {
    setMoving(true)
    setTarget(undefined)
  }

  function stop() {
    setMoving(false)
    setTarget(undefined)
  }

  function clearTarget() {
    setTarget(undefined)
  }

  // Scrolling with the arrow keys can put another row under a still pointer.
  // Only follow the pointer when it moves.
  function pointAt(id: number, x: number, y: number) {
    const position = `${x},${y}`

    if (position === pointer.current) {
      return
    }

    pointer.current = position

    if (target?.id !== id) {
      setTarget(id === selected ? undefined : { id, byKey: false })
    }
  }

  function stepTarget(direction: 1 | -1, toEnd: boolean) {
    const last = ids.length - 1
    const current = highlighted === undefined ? -1 : ids.indexOf(highlighted)
    const next = toEnd
      ? direction === 1
        ? last
        : 0
      : Math.max(0, Math.min(last, current + direction))

    if (ids.length) {
      setTarget({
        id: ids[next],
        byKey: true,
      })
    }
  }

  return {
    isMoving,
    target: target?.id,
    // Set only while the arrow keys chose the destination.
    keyTarget: isMoving && target?.byKey ? target.id : undefined,
    highlighted,
    start,
    stop,
    clearTarget,
    pointAt,
    stepTarget,
  }
}
