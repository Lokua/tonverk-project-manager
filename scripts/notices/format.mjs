const divider = '='.repeat(80)

const introduction = `Third-party notices for Tonverk Project Manager

The app includes the software below, for one or more of macOS, Windows and
Linux. Each license applies only to the components listed above it. Source code
for each component is available at its link.
`

/** Write the notices, printing a license once for all components that share it. */
export function formatNotices(components) {
  const groups = new Map()

  for (const component of components) {
    for (const text of component.texts) {
      // Packages wrap and indent the same license differently.
      const key = text.replace(/\s+/g, ' ').trim()
      const group = groups.get(key) ?? {
        text: tidy(text),
        entries: new Set(),
      }

      group.entries.add(describe(component))
      groups.set(key, group)
    }
  }

  const sections = [...groups.values()]
    .map(({ text, entries }) => `${[...entries].sort().join('\n')}\n\n${text}`)
    .sort()

  return [introduction, ...sections.map((section) => `${section}\n`)].join(
    `\n${divider}\n\n`,
  )
}

function describe({ name, license, url }) {
  return license ? `${name} (${license})\n  ${url}` : `${name}\n  ${url}`
}

function tidy(text) {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f]+$/gm, '')
    .replace(/^\n+/, '')
    .trimEnd()
}
