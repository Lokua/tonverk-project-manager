type Modifiers = {
  metaKey: boolean
  ctrlKey: boolean
}

export const isMac = navigator.platform.startsWith('Mac')
export const isWindows = navigator.platform.startsWith('Win')

// Command on a Mac, Ctrl everywhere else.
export function holdsCommand(event: Modifiers) {
  return isMac ? event.metaKey : event.ctrlKey
}

// Control on a Mac, the Windows or Super key everywhere else.
export function holdsSystemKey(event: Modifiers) {
  return isMac ? event.ctrlKey : event.metaKey
}

export function formatShortcut(key: string, shift = false) {
  return isMac
    ? `${shift ? '⇧' : ''}⌘${key}`
    : `Ctrl+${shift ? 'Shift+' : ''}${key}`
}
