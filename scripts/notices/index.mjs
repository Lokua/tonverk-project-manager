import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

import { $, write } from 'bun'
import { build } from 'vite'

import { crateTexts, embedded, rocksdbTexts } from './components.mjs'
import { formatNotices } from './format.mjs'

// Every system in a release. The file covers all of them.
const targets = [
  'aarch64-apple-darwin',
  'x86_64-apple-darwin',
  'x86_64-pc-windows-msvc',
  'x86_64-unknown-linux-gnu',
]

const texts = resolve('scripts/notices/texts')
const licenseFile = /^(licen[sc]e|copying|copyright|notice)/i

const components = [
  ...(await findCrates()),
  ...(await findPackages()),
  ...embedded.map(({ name, url, text }) => ({
    name,
    url,
    texts: [readFileSync(join(texts, text), 'utf8')],
  })),
]

await write('THIRD-PARTY-NOTICES.txt', formatNotices(components))
console.log(`Wrote notices for ${components.length} components.`)

/** Find the Rust crates compiled into the app, without build tools. */
async function findCrates() {
  const { packages } =
    await $`cargo metadata --locked --format-version 1`.json()
  const shipped = new Set()

  for (const target of targets) {
    const tree =
      await $`cargo tree --locked --edges normal,no-proc-macro --target ${target} --prefix none --format {p}`.text()

    for (const line of tree.trim().split('\n')) {
      const [name, version] = line.split(' ')
      shipped.add(`${name} ${version.slice(1)}`)
    }
  }

  return packages
    .filter(({ name, version, source }) => {
      return source && shipped.has(`${name} ${version}`)
    })
    .map((crate) => ({
      name: `${crate.name} ${crate.version}`,
      license: crate.license,
      url: crate.repository ?? `https://crates.io/crates/${crate.name}`,
      texts: readCrateTexts(crate),
    }))
}

function readCrateTexts({ name, license, manifest_path }) {
  const folder = dirname(manifest_path)

  if (name === 'librocksdb-sys') {
    return rocksdbTexts.map((path) => readFileSync(join(folder, path), 'utf8'))
  }

  if (crateTexts[name]) {
    return crateTexts[name].map((path) => {
      return readFileSync(join(texts, path), 'utf8')
    })
  }

  return readLicenseFiles(name, license, folder)
}

/** Find the npm packages whose code is in the built UI. */
async function findPackages() {
  const [{ output }] = await build({
    logLevel: 'warn',
    build: {
      write: false,
    },
  })
  const folders = new Set()

  for (const { modules = {} } of output) {
    for (const [path, { renderedLength }] of Object.entries(modules)) {
      const folder = path.match(/^\0?(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)/)

      if (folder && renderedLength > 0) {
        folders.add(folder[1])
      }
    }
  }

  return [...folders].map((folder) => {
    const { name, version, license } = JSON.parse(
      readFileSync(join(folder, 'package.json'), 'utf8'),
    )

    return {
      name: `${name} ${version}`,
      license,
      url: `https://www.npmjs.com/package/${name}`,
      texts: readLicenseFiles(name, license, folder),
    }
  })
}

function readLicenseFiles(name, license, folder) {
  const files = readdirSync(folder, {
    withFileTypes: true,
  })
    .filter((entry) => {
      return (
        entry.isFile() &&
        licenseFile.test(entry.name) &&
        !entry.name.endsWith('.spdx')
      )
    })
    .map((entry) => entry.name)
    .sort()

  if (files.length === 0) {
    throw new Error(
      `${name} has no license file. Add its text to scripts/notices.`,
    )
  }

  return chooseFiles(license, files).map((file) => {
    return readFileSync(join(folder, file), 'utf8')
  })
}

/** Use the MIT license alone when a package offers a choice. */
function chooseFiles(license, files) {
  const offersMit = /\bMIT\b/.test(license) && /\bOR\b|\//.test(license)
  const mit = files.filter((file) => /mit/i.test(file))

  if (!offersMit || /\bAND\b/.test(license) || mit.length === 0) {
    return files
  }

  return [...mit, ...files.filter((file) => /^(copyright|notice)/i.test(file))]
}
