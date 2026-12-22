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

export type ReferenceIndex = {
  files: Record<
    string,
    {
      project: string
      samples: number[]
      wavetables: number[]
    }[]
  >
  usage: Record<string, Pool['usage']>
  skipped: Record<string, string>
}

export type Replacement = { id: number; before: string; after: string }

type HostMessage =
  | { type: 'saved'; index: number; backup: string }
  | { type: 'saveFailed'; message: string }
  | { type: 'close' }
  | { type: 'references'; index: ReferenceIndex }
  | { type: 'ready' }
  | { type: 'samples'; pool: Pool; editable: boolean }
  | { type: 'cancelled' }
  | { type: 'failed'; message: string }
  | { type: 'loaded'; card: Card; project: number | null; missing: boolean }

declare global {
  interface Window {
    ipc: {
      postMessage: (command: string) => void
    }
    onHostMessage?: (message: HostMessage) => void
  }
}

export function connect(receive: (message: HostMessage) => void) {
  window.onHostMessage = receive

  return () => {
    delete window.onHostMessage
  }
}

export function restoreSelection() {
  window.ipc.postMessage('hello')
}

export function chooseCard() {
  window.ipc.postMessage('choose')
}

export function openProject(index: number) {
  window.ipc.postMessage(`open:${index}`)
}

export function saveReplacements(changes: Replacement[]) {
  window.ipc.postMessage(`save:${JSON.stringify(changes)}`)
}

export function quit() {
  window.ipc.postMessage('quit')
}

export async function loadAudio(
  kind: AudioKind,
  slot: number,
  signal?: AbortSignal,
) {
  const response = await request(`${kind}/${slot}`, signal)

  return response.arrayBuffer()
}

export async function loadCardFiles(signal?: AbortSignal) {
  const response = await request('files', signal)

  return (await response.json()) as string[]
}

export async function loadCardAudio(path: string, signal?: AbortSignal) {
  const response = await request(`file/${encodeURIComponent(path)}`, signal)

  return response.arrayBuffer()
}

async function request(path: string, signal?: AbortSignal) {
  const response = await fetch(`tonverk://audio/${path}`, {
    signal,
  })

  if (!response.ok) {
    throw new Error(await response.text())
  }

  return response
}
