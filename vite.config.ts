import react from '@vitejs/plugin-react'
import { defineConfig, type UserConfig } from 'vite'

const root = 'src/frontend'

const build: UserConfig = {
  root,
  esbuild: {
    jsxDev: false,
  },
  build: {
    // Relative to `root`. Vite won't empty a folder outside it by default.
    outDir: '../../dist',
    emptyOutDir: true,
    lib: {
      entry: 'index.tsx',
      formats: ['iife'],
      name: 'Tonverk',
      fileName: () => 'app.js',
    },
  },
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
}

const serve: UserConfig = {
  root,
  plugins: [react()],
  clearScreen: false,
  optimizeDeps: {
    entries: ['index.tsx'],
  },
  server: {
    host: '127.0.0.1',
  },
}

export default defineConfig(({ command }) =>
  command === 'serve' ? serve : build,
)
