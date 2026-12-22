import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'

import { build, createServer } from 'vite'

// The native app embeds this file, so it won't compile without it.
if (!existsSync('dist/app.js')) {
  await build()
}

const server = await createServer()
await server.listen()

const app = spawn('cargo', ['run'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    TONVERK_DEV_SERVER: server.resolvedUrls.local[0],
  },
})

app.on('error', (error) => {
  console.error(`Could not start cargo. ${error.message}`)
  process.exit(1)
})

app.on('exit', async (code) => {
  await server.close()
  process.exit(code ?? 1)
})
