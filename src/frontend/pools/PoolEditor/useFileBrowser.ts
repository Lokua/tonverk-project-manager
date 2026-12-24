import { useState } from 'react'

import { folderOf } from '../../project/cardFiles'
import type { AudioKind } from '../../project/pools'

type Hear = 'current' | 'new'

type Browser = {
  folder: string
  query: string
  candidate?: string
  hear: Hear
}

// Keep the place in the card's files while choosing one for a slot. Paths are
// relative to the card.
export default function useFileBrowser(kind: AudioKind) {
  const [browser, setBrowser] = useState<Browser>()
  // Samples and wavetables usually live in different folders.
  const [lastFolders, setLastFolders] = useState<
    Partial<Record<AudioKind, string>>
  >({})

  function change(changes: Partial<Browser>) {
    setBrowser(
      (previous) =>
        previous && {
          ...previous,
          ...changes,
        },
    )
  }

  // Start at the slot's file. An empty slot starts where the last search
  // ended, or near its neighbors.
  function open(path: string | undefined, neighbor: string | undefined) {
    const nearby = neighbor === undefined ? '' : folderOf(neighbor)

    setBrowser({
      folder: path ? folderOf(path) : (lastFolders[kind] ?? nearby),
      query: '',
      hear: 'current',
    })
  }

  // Remember the folder for the next empty slot.
  function finish() {
    setLastFolders({
      ...lastFolders,
      [kind]: browser?.folder,
    })
    setBrowser(undefined)
  }

  function close() {
    setBrowser(undefined)
  }

  // Go to another slot's file, or stay in place if the slot is empty.
  function follow(path?: string) {
    change({
      ...(path && {
        folder: folderOf(path),
        query: '',
      }),
      candidate: undefined,
      hear: 'current',
    })
  }

  function pick(candidate: string) {
    change({
      candidate,
      hear: 'new',
    })
  }

  function changeFolder(folder: string) {
    change({
      folder,
    })
  }

  function changeQuery(query: string) {
    change({
      query,
    })
  }

  function hear(choice: Hear) {
    change({
      hear: choice,
    })
  }

  return {
    // Undefined while closed.
    browser,
    open,
    finish,
    close,
    follow,
    pick,
    changeFolder,
    changeQuery,
    hear,
  }
}
