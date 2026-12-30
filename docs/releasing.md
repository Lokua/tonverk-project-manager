# Releasing

## Local Builds

Follow [Building From Source](../README.md#building-from-source) to install the
prerequisites and dependencies. Run `bun start` to build and open the app or
`bun run build` to build it without opening it. Neither command needs signing
credentials or publishes anything.

For an optimized executable, run `bun run ui && cargo build --release --locked`.
The executable is in `target/release` and includes the UI.

## Publishing a Release

> **Only @Lokua can currently publish official releases.** The release process
> requires write access to this repository and the Mac signing and notarization
> credentials.

Pushing or merging to `main` does not publish a release.

1. Set `version` in `package.json`. Move the Unreleased changes in
   `CHANGELOG.md` under a heading for that version, such as
   `## 0.2.0 - 2027-01-05`. They become the release notes.
2. If dependencies or the Rust version changed, update the
   [third-party notices](#third-party-notices).
3. Commit and push to `main`.
4. On the Mac, run:

   ```sh
   bun run release
   ```

   It builds, signs and notarizes the Mac app, which takes a few minutes and
   needs the Mac awake. Then GitHub builds and tests the Windows and Linux apps,
   and publishes the release with all three.

If any build or test fails, nothing is published and the release stays a draft.
Run the command again to retry. If the fix needed a new commit, delete the draft
first.

## Third-Party Notices

Every download includes `LICENSE.txt` and `THIRD-PARTY-NOTICES.txt`. Run
`bun run update-notices` to rebuild the notices from the Rust and npm packages
in the app.

If a package has no license file, the command stops and names it. Add its text
to `scripts/notices/texts` and list it in
[components.mjs](../scripts/notices/components.mjs). That file also lists code
no package declares, such as the Rust standard library and code inside RocksDB.
Check those entries when you update Rust, RocksDB or WebView2.

## Testing Windows and Linux Builds

Run `gh workflow run build.yml` to build and test the Windows and Linux apps
without publishing a release. Download the apps from the workflow run page.

## Build Times

The builds on GitHub cache their dependencies, including RocksDB, which takes
the longest to compile. The cache starts over when dependencies or the Rust
version change, or after a week without a build.

## Mac Signing Setup

The release Mac needs the Steinmetz Electronics LLC Developer ID Application
certificate and its private key in the login Keychain. For a fork, set
`identity` and `notaryProfile` in [mac.mjs](../scripts/release/mac.mjs) to your
own signing identity and Keychain profile name. Use
`security find-identity -v -p codesigning` to find the full identity.

For notarization, replace the placeholders below. Use the profile name from
`notaryProfile` and the Team ID from the signing identity. Enter your
app-specific password at the prompt so it stays out of shell history.

```sh
xcrun notarytool store-credentials YOUR_PROFILE_NAME \
  --apple-id YOUR_APPLE_ACCOUNT_EMAIL --team-id YOUR_TEAM_ID
```
