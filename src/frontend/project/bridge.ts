import { isWindows } from '../shared/keyboard'
import type { AudioKind, Pools } from './pools'
import type { PatternEdit, Patterns } from './patterns'
import type { Preferences } from './preferences'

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
  usage: Record<string, Pools['usage']>
  skipped: Record<string, string>
}

export type ProjectEdits = {
  samples: SlotEdits
  wavetables: SlotEdits
  patterns: PatternEdit[]
}

export type SlotEdits = {
  // Every slot whose file differs from the saved project. Null means empty.
  assignments: { id: number; before: string | null; after: string | null }[]
  // Saved and new slots for pattern references that follow a file.
  moves: number[][]
}

// WebView2 serves custom schemes as subdomains.
const audioFilesRoot = isWindows
  ? 'http://tonverk.audio_files'
  : 'tonverk://audio_files'

type HostMessage =
  | { type: 'saved'; index: number; backup: string }
  | { type: 'saveFailed'; message: string }
  | { type: 'close' }
  | { type: 'openSettings' }
  | { type: 'preferences'; preferences: Preferences }
  | { type: 'references'; index: ReferenceIndex }
  | { type: 'ready' }
  | {
      type: 'opened'
      pools: Pools
      // Null when the project's patterns can't be read.
      patterns: Patterns | null
      editable: boolean
    }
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

export function saveEdits(edits: ProjectEdits) {
  window.ipc.postMessage(`save:${JSON.stringify(edits)}`)
}

export function savePreferences(preferences: Preferences) {
  window.ipc.postMessage(`preferences:${JSON.stringify(preferences)}`)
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
  const response = await fetch(`${audioFilesRoot}/${path}`, {
    signal,
  })

  if (!response.ok) {
    throw new Error(await response.text())
  }

  return response
}
