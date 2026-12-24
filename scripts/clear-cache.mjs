import { rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

// Matches `folder` in src/backend/settings/storage.rs.
const selection = join(
  findDataFolder(),
  'Tonverk Project Manager',
  'selection.json',
)

rmSync(selection, {
  force: true,
})
console.log('Cleared the saved SD card folder and project.')

function findDataFolder() {
  if (process.platform === 'darwin') {
    return join(homedir(), 'Library/Application Support')
  }

  if (process.platform === 'win32') {
    return process.env.LOCALAPPDATA ?? join(homedir(), 'AppData/Local')
  }

  return process.env.XDG_DATA_HOME || join(homedir(), '.local/share')
}
