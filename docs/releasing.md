# Releasing

Merging or pushing to `main` never releases anything. A release starts only when
you run `bun run release`.

1. Set `version` in `package.json`. Move the Unreleased changes in
   `CHANGELOG.md` under a heading for that version, such as
   `## 0.2.0 - 2027-01-05`. They become the release notes.
2. Commit and push to `main`.
3. On the Mac, run:

   ```sh
   bun run release
   ```

   It builds, signs and notarizes the Mac app, which takes a few minutes and
   needs the Mac awake. Then GitHub builds and tests the Windows and Linux apps,
   and publishes the release with all three.

If any build or test fails, nothing is published and the release stays a draft.
Run the command again to retry. If the fix needed a new commit, delete the draft
first.

## Trying a Build

These are separate from releasing and never publish anything.

- `bun run mac-app` builds and signs the Mac app like a release does, then opens
  it. The app is in `target/mac`. It isn't notarized.
- `gh workflow run build.yml` builds and tests the Windows and Linux apps. The
  downloads are on the run's page.

## Build Times

The builds on GitHub cache their dependencies, including RocksDB, which takes
the longest to compile. The cache starts over when dependencies or the Rust
version change, or after a week without a build.

## Mac Signing Setup

The Mac needs the Developer ID Application certificate for Steinmetz Electronics
in its login Keychain. It also needs the `se-dsp-notary` profile that `se-dsp`
uses. To add the profile on a new Mac:

```sh
xcrun notarytool store-credentials se-dsp-notary \
  --apple-id YOUR_APPLE_ACCOUNT_EMAIL --team-id K227F849W8
```
