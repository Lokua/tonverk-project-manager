import { $ } from 'bun'

import { version } from '../package.json'
import { app, buildMacApp } from './release/mac.mjs'

// Build and sign the Mac app as a release would, then open it. Skips Apple's
// notarization and never touches GitHub.
await buildMacApp(version, {
  notarize: false,
})

// Open a new copy, even if an older build is still running.
await $`open -n ${app}`
