import { $, file } from 'bun'

import { version } from '../../package.json'
import { releaseNotes } from './changelog.mjs'
import { buildMacApp, checkMacSigning } from './mac.mjs'

const tag = `v${version}`

try {
  await release()
} catch (error) {
  console.error(error.stderr?.toString() || error.message)
  process.exitCode = 1
}

async function release() {
  const notes = releaseNotes(await file('CHANGELOG.md').text(), version)
  const commit = await checkSource()
  await checkMacSigning()
  await checkUnpublished(commit)

  const zip = await buildMacApp(version, {
    notarize: true,
  })
  await createDraft(commit, notes)
  await $`gh release upload ${tag} ${zip} --clobber`

  // The workflow adds the other apps and publishes the release.
  await $`gh workflow run release.yml --ref main -f tag=${tag} -f commit=${commit}`

  console.log(`
The Mac app is done, and GitHub is building the rest. It publishes ${tag} when
every build and test passes. You don't need to keep this Mac on.

To check on it: gh run list --workflow release.yml`)
}

/** Return the commit to release, which must already be on GitHub. */
async function checkSource() {
  if (await $`git status --porcelain`.text()) {
    throw new Error('Commit or stash your changes before releasing.')
  }

  await $`git fetch --quiet origin main`
  const commit = (await $`git rev-parse HEAD`.text()).trim()
  const pushed = await $`git merge-base --is-ancestor ${commit} origin/main`
    .nothrow()
    .quiet()

  if (pushed.exitCode !== 0) {
    throw new Error('Push this commit to main before releasing.')
  }

  return commit
}

/** Stop if this version is out, or has a draft for another commit. */
async function checkUnpublished(commit) {
  const draft = await findRelease()

  if (!draft) {
    return
  }

  if (!draft.isDraft) {
    throw new Error(`${tag} is already published. Use a new version.`)
  }

  const { targetCommitish } =
    await $`gh release view ${tag} --json targetCommitish`.json()

  if (targetCommitish !== commit) {
    throw new Error(
      `The ${tag} draft is for another commit. Delete it to start over: ` +
        `gh release delete ${tag}`,
    )
  }
}

/** Create the draft, unless a failed attempt left one. */
async function createDraft(commit, notes) {
  if (await findRelease()) {
    return
  }

  // GitHub creates the tag when the release is published.
  await $`gh release create ${tag} --draft --target ${commit} --title ${tag} --notes ${notes}`
}

async function findRelease() {
  const releases =
    await $`gh release list --limit 100 --json tagName,isDraft`.json()
  return releases.find((release) => {
    return release.tagName === tag
  })
}
