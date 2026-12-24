/** Get a version's changelog entries, for the release notes. */
export function releaseNotes(changelog, version) {
  if (section(changelog, 'Unreleased')) {
    throw new Error(
      `Move the Unreleased changes in CHANGELOG.md under ${version} first.`,
    )
  }

  const notes = section(changelog, version)

  if (!notes) {
    throw new Error(`CHANGELOG.md has no entries for ${version}.`)
  }

  return notes
}

function section(changelog, title) {
  const sections = changelog.split(/^## /m).slice(1)
  const match = sections.find((text) => {
    return text.split(/\s/, 1)[0] === title
  })
  return match?.slice(match.indexOf('\n')).trim()
}
