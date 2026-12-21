import { rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const selection = join(
  homedir(),
  'Library/Application Support/Tonverk Project Manager/selection.json',
)

rmSync(selection, {
  force: true,
})
console.log('Cleared the saved SD card folder and project.')
