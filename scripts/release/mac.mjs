import { mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { $, file, write } from 'bun'

const name = 'Tonverk Project Manager'
const binary = 'tonverk-project-manager'
const targets = ['aarch64-apple-darwin', 'x86_64-apple-darwin']
const identity =
  'Developer ID Application: Steinmetz Electronics LLC (K227F849W8)'
const notaryProfile = 'se-dsp-notary'

// The UI uses CSS light-dark(), which needs the WebKit in macOS 14.5.
const minimumSystem = '14.5'

const folder = resolve('target/mac')
export const app = join(folder, `${name}.app`)

export async function checkMacSigning() {
  const identities = await $`security find-identity -v -p codesigning`.text()

  if (!identities.includes(identity)) {
    throw new Error(`Missing signing identity: ${identity}`)
  }

  await $`xcrun notarytool history --keychain-profile ${notaryProfile}`.quiet()
}

/** Build the signed app for Apple silicon and Intel, and return its zip. */
export async function buildMacApp(version, { notarize }) {
  await buildBundle(version)
  await $`codesign --force --timestamp --options runtime --sign ${identity} ${app}`

  const zip = join(folder, `${binary}-v${version}-macos.zip`)
  await zipApp(zip)

  if (notarize) {
    await submitForNotarization(zip)
    await $`xcrun stapler staple ${app}`
    // A zip can't hold the notarization ticket, so zip the stapled app again.
    await zipApp(zip)
    await $`spctl --assess --type execute --verbose ${app}`
  }

  await $`codesign --verify --strict --verbose ${app}`
  return zip
}

async function buildBundle(version) {
  const contents = join(app, 'Contents')
  const executable = join(contents, 'MacOS', binary)

  await $`rustup target add ${targets}`.quiet()
  await $`bun run ui`
  await $`cargo build --release --locked ${targets.flatMap((target) => [
    '--target',
    target,
  ])}`.env({
    ...process.env,
    MACOSX_DEPLOYMENT_TARGET: minimumSystem,
  })

  rmSync(folder, {
    recursive: true,
    force: true,
  })
  mkdirSync(join(contents, 'MacOS'), {
    recursive: true,
  })

  const builds = targets.map((target) => {
    return join('target', target, 'release', binary)
  })
  await $`lipo -create ${builds} -output ${executable}`
  await write(
    join(contents, 'Resources', 'AppIcon.icns'),
    file('assets/icon/mac.icns'),
  )

  for (const name of ['LICENSE.txt', 'THIRD-PARTY-NOTICES.txt']) {
    await write(join(contents, 'Resources', name), file(name))
  }

  await write(join(contents, 'Info.plist'), infoPlist(version))
  await $`plutil -lint ${join(contents, 'Info.plist')}`
}

async function zipApp(zip) {
  rmSync(zip, {
    force: true,
  })
  await $`ditto -c -k --keepParent ${app} ${zip}`
}

async function submitForNotarization(zip) {
  const profile = ['--keychain-profile', notaryProfile]
  const result =
    await $`xcrun notarytool submit ${zip} ${profile} --wait --output-format json`.json()

  if (result.status !== 'Accepted') {
    await $`xcrun notarytool log ${result.id} ${profile}`
    throw new Error(`Apple didn't notarize the app: ${result.status}`)
  }
}

function infoPlist(version) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>${name}</string>
  <key>CFBundleIdentifier</key>
  <string>net.lokua.tonverk-project-manager</string>
  <key>CFBundleExecutable</key>
  <string>${binary}</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>${version}</string>
  <key>CFBundleVersion</key>
  <string>${version}</string>
  <key>LSMinimumSystemVersion</key>
  <string>${minimumSystem}</string>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
`
}
