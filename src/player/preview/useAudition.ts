import { useEffect, useEffectEvent, useRef, type RefObject } from 'react'

type Options = {
  // Whether there is something to play, and whether it has loaded.
  available: boolean
  ready: boolean
  playing: boolean
  playRequest: number
  handledRequest: RefObject<number>
  onPlay: () => void
  onStop: () => void
}

// Play for the Space and Return keys and for each new play request. A request
// that arrives while the audio loads plays when it is ready.
export default function useAudition({
  available,
  ready,
  playing,
  playRequest,
  handledRequest,
  onPlay,
  onStop,
}: Options) {
  const pendingPlay = useRef(false)

  const onAudition = useEffectEvent(() => {
    if (!available) {
      return
    }

    if (ready) {
      onPlay()
    } else {
      pendingPlay.current = true
    }
  })

  const onPlayKey = useEffectEvent((key: string) => {
    if (playing && key === ' ') {
      onStop()
    } else {
      onAudition()
    }
  })

  useEffect(function listenForPlayback() {
    function onKeyDown(event: KeyboardEvent) {
      const isPlayKey = event.key === ' ' || event.key === 'Enter'
      const target = event.target
      const isFile =
        target instanceof HTMLElement && target.matches('[data-file]')
      const hasOwnAction =
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest(
            'button, input:not([type=range]), select, textarea, a, summary',
          )) &&
        !(isFile && event.key === ' ')

      if (
        !isPlayKey ||
        hasOwnAction ||
        document.querySelector('dialog[open]') ||
        event.defaultPrevented ||
        event.isComposing ||
        event.metaKey ||
        event.altKey ||
        event.ctrlKey ||
        event.shiftKey
      ) {
        return
      }

      event.preventDefault()

      if (!event.repeat) {
        onPlayKey(event.key)
      }
    }

    window.addEventListener('keydown', onKeyDown)

    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  useEffect(
    function playOnRequest() {
      if (handledRequest.current !== playRequest) {
        handledRequest.current = playRequest
        onAudition()
      }
    },
    [handledRequest, playRequest],
  )

  useEffect(
    function playWhenReady() {
      if (ready && pendingPlay.current) {
        pendingPlay.current = false
        onAudition()
      }
    },
    [ready],
  )
}
