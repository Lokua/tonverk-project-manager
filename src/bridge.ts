import type { AudioKind, Pool } from './banks'

export type Project = {
  name: string
  path: string
  factory: boolean
}

export type Card = {
  root: string
  projects: Project[]
}

type HostMessage =
  | { type: 'ready' }
  | { type: 'samples'; pool: Pool }
  | { type: 'cancelled' }
  | { type: 'failed'; message: string }
  | { type: 'loaded'; card: Card; project: number | null; missing: boolean }

declare global {
  interface Window {
    ipc: {
      postMessage: (command: 'hello' | 'choose' | `open:${number}`) => void
    }
    onHostMessage?: (message: HostMessage) => void
  }
}

export function connect(receive: (message: HostMessage) => void) {
  window.onHostMessage = receive
  window.ipc.postMessage('hello')

  return () => {
    delete window.onHostMessage
  }
}

export function chooseCard() {
  window.ipc.postMessage('choose')
}

export function openProject(index: number) {
  window.ipc.postMessage(`open:${index}`)
}

export async function loadAudio(
  kind: AudioKind,
  slot: number,
  signal?: AbortSignal,
) {
  const response = await fetch(`tonverk://audio/${kind}/${slot}`, {
    signal,
  })

  if (!response.ok) {
    throw new Error(await response.text())
  }

  return response.arrayBuffer()
}
