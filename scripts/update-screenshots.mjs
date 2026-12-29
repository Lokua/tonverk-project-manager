import { access, copyFile, mkdtemp, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { file, spawn, write } from 'bun'

const project = '26Lb'
const themes = ['light', 'dark']
const modes = ['patterns', 'pools']

try {
  await updateScreenshots()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}

async function updateScreenshots() {
  if (process.platform !== 'darwin') {
    throw new Error('Updating the README screenshots requires macOS.')
  }

  const root = await findCardRoot()
  const folder = await mkdtemp(join(tmpdir(), 'tonverk-screenshots-'))

  try {
    await Promise.all([
      write(
        join(folder, 'selection.json'),
        JSON.stringify({
          root,
          project: null,
        }),
      ),
      write(
        join(folder, 'preferences.json'),
        JSON.stringify({
          editingMode: 'pools',
          loopMode: 'once',
          note: 36,
          playOnSelect: false,
          theme: 'system',
        }),
      ),
      write(
        join(folder, 'capture.js'),
        `(${captureInApp})(${JSON.stringify({ project, themes })})`,
      ),
    ])

    const app = spawn(['bun', 'start'], {
      env: {
        ...process.env,
        TONVERK_DEV_SERVER: undefined,
        TONVERK_SCREENSHOT_DIR: folder,
      },
      stdin: 'inherit',
      stdout: 'inherit',
      stderr: 'inherit',
    })
    const code = await app.exited

    if (code !== 0) {
      throw new Error(`The dev app exited with status ${code}.`)
    }

    const names = themes.flatMap((theme) =>
      modes.map((mode) => `${mode}-${theme}.png`),
    )
    await Promise.all(
      names.map(async (name) => {
        const screenshot = file(join(folder, name))

        if (!(await screenshot.exists()) || screenshot.size === 0) {
          throw new Error(
            `The app did not capture ${name}. See the app output.`,
          )
        }
      }),
    )

    for (const name of names) {
      const destination = join('docs/screenshots', name)
      await copyFile(join(folder, name), destination)
      console.log(`Updated ${destination}`)
    }
  } finally {
    await rm(folder, {
      recursive: true,
      force: true,
    })
  }
}

async function findCardRoot() {
  const selection = join(
    homedir(),
    'Library/Application Support/Tonverk Project Manager',
    'selection.json',
  )
  const saved = file(selection)
  const argument = process.argv[2]
  const path = argument ?? ((await saved.exists()) && (await saved.json()).root)

  if (!path) {
    throw new Error('Pass the path to the SD card copy containing 26Lb.')
  }

  const root = resolve(path)
  const database = join(root, 'User/Projects', project, 'CURRENT')
  await access(database).catch(() => {
    throw new Error(`Could not find ${project} in the SD card copy at ${root}.`)
  })
  return root
}

// Serialized into the debug WebView. Keep all DOM interactions in this scope.
async function captureInApp({ project, themes }) {
  const captureUrl = 'tonverk-screenshot://window/'
  const modeButtons = 'nav[aria-label="Editing mode"] button'
  const projectButton = 'button[aria-controls="projects"]'
  const patternTable = 'table[aria-label="Patterns in bank A"]'
  const poolTable = 'table[aria-label="Bank A"]'

  try {
    await click('button[title]', project)
    await waitFor(
      `the ${project} editor`,
      () => find(projectButton, project) && document.querySelector(modeButtons),
    )

    for (const theme of themes) {
      await setTheme(theme)

      await click(modeButtons, 'Patterns')
      await selectRow(patternTable, 'A03')
      await capture(`patterns-${theme}.png`)

      await click(modeButtons, 'Pools')
      await selectRow(poolTable, '8', 'bd-rny.wav')
      await waitFor('the sample waveform', () =>
        document.querySelector('canvas[aria-label="Waveform"]'),
      )
      await waitFor(
        'the sample usage scan',
        () => !find('[role="status"]', 'Checking other projects…'),
      )
      await capture(`pools-${theme}.png`)
    }
  } catch (error) {
    await fetch(`${captureUrl}error`, {
      method: 'POST',
      body: error.message,
    })
  } finally {
    window.ipc.postMessage('quit')
  }

  async function setTheme(theme) {
    const dialog = 'dialog[open]'
    await click('button[aria-label="Settings"]')
    await click(`${dialog} button`, theme === 'light' ? 'Light' : 'Dark')
    await click(`${dialog} button`, 'Close')
    await waitFor(
      `the ${theme} theme`,
      () =>
        document.documentElement.dataset.theme === theme &&
        !document.querySelector(dialog),
    )
  }

  async function selectRow(table, slot, filename) {
    const label = filename ? `slot ${slot} (${filename})` : `pattern ${slot}`
    const row = await waitFor(label, () =>
      Array.from(document.querySelectorAll(`${table} tbody tr`)).find(
        (row) =>
          row.querySelector('th[scope="row"]')?.textContent.trim() === slot &&
          (!filename || row.cells[1].textContent.trim() === filename),
      ),
    )
    row.click()
    await waitFor(
      `selection of ${label}`,
      () => row.getAttribute('aria-selected') === 'true',
    )
  }

  async function capture(filename) {
    document.activeElement?.blur()
    await document.fonts.ready
    // Wait for the final selection and theme to paint before the OS captures.
    await new Promise((done) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(done)
      })
    })
    const response = await fetch(captureUrl + filename)

    if (!response.ok) {
      throw new Error(`Could not capture ${filename}. ${await response.text()}`)
    }
  }

  async function click(selector, label) {
    const button = await waitFor(label ?? selector, () => find(selector, label))
    button.click()
  }

  function find(selector, label) {
    return Array.from(document.querySelectorAll(selector)).find(
      (element) =>
        !element.disabled && (!label || element.textContent.trim() === label),
    )
  }

  async function waitFor(label, read) {
    const deadline = Date.now() + 30_000

    while (Date.now() < deadline) {
      const result = read()

      if (result) {
        return result
      }

      await new Promise((done) => {
        setTimeout(done, 50)
      })
    }

    throw new Error(`Timed out waiting for ${label}.`)
  }
}
