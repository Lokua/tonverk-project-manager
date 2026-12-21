async function checkClicks() {
  await waitFor(() => window.onHostMessage)
  window.onHostMessage({
    type: 'loaded',
    card: {
      root: '/card',
      projects: [{ name: 'Test', path: 'Test', factory: false }],
    },
  })
  click(await waitFor(() => document.querySelector('#projects button')))
  await waitFor(() => document.querySelector('#projects [aria-pressed=true]'))
  window.onHostMessage({
    type: 'samples',
    pool: {
      slots: { 1: 'first.wav', 102: 'last.wav' },
      internal: {},
      wavetables: { 1: 'wave.wav' },
      missingWavetables: [],
      usage: { bySlot: {}, wavetables: {}, limitations: [] },
    },
  })
  const first = await waitFor(() =>
    document.querySelector('tbody tr:nth-child(2) td'),
  )
  click(first)
  await waitFor(
    () => first.parentElement.getAttribute('aria-selected') === 'true',
  )

  if (document.querySelector('tbody button, [role=region][tabindex]')) {
    throw new Error('Sample cells and scroll panel should not be tab stops')
  }

  await move('ArrowDown', 2)
  await move('ArrowUp', 1)
  await move('ArrowDown', 127, true)
  await move('ArrowUp', 0, true)

  const toggle = document.querySelector('[aria-controls=projects]')
  click(toggle)
  await waitFor(() => toggle.getAttribute('aria-expanded') === 'false')
  window.ipc.postMessage('passed')
}

async function move(key, expected, metaKey = false) {
  document.body.dispatchEvent(
    new KeyboardEvent('keydown', {
      key,
      metaKey,
      bubbles: true,
      cancelable: true,
    }),
  )
  await waitFor(
    () =>
      document.querySelector('tbody [aria-selected=true] th')?.textContent ===
      String(expected),
  )
}

function click(button) {
  const { x, y, width, height } = button.getBoundingClientRect()
  const target = document.elementFromPoint(x + width / 2, y + height / 2)

  if (!button.contains(target)) {
    throw new Error(`Click on ${button.innerText} hit ${target?.innerText}`)
  }

  target.click()
}

async function waitFor(read) {
  const end = performance.now() + 3000

  while (performance.now() < end) {
    const result = read()

    if (result) {
      return result
    }

    await new Promise((resolve) => setTimeout(resolve, 25))
  }

  throw new Error(`Timed out waiting for ${read}`)
}

checkClicks().catch((error) => window.ipc.postMessage(error.message))
