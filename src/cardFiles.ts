const collator = new Intl.Collator('en', {
  numeric: true,
})

export function sortPaths(paths: string[]) {
  return [...paths].sort(collator.compare)
}

export function fileName(path: string) {
  return path.slice(path.lastIndexOf('/') + 1)
}

// Folders end with a slash. The card root is an empty string.
export function folderOf(path: string) {
  return path.slice(0, path.lastIndexOf('/') + 1)
}

// A missing sample can point to a folder that no longer exists.
export function nearestFolder(files: string[], folder: string): string {
  if (!folder || files.some((file) => file.startsWith(folder))) {
    return folder
  }

  return nearestFolder(files, folderOf(folder.slice(0, -1)))
}

export function listFolder(files: string[], folder: string) {
  const inside = files.filter((file) => file.startsWith(folder))
  const counts = new Map<string, number>()

  for (const file of inside) {
    const [name, ...rest] = file.slice(folder.length).split('/')

    if (rest.length) {
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
  }

  return {
    folders: [...counts].sort(([a], [b]) => collator.compare(a, b)),
    files: inside.filter((file) => folderOf(file) === folder),
  }
}

// Every word has to appear somewhere in the path.
export function searchFiles(files: string[], query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)

  return files.filter((file) => {
    const path = file.toLowerCase()

    return words.every((word) => path.includes(word))
  })
}
