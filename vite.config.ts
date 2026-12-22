import react from '@vitejs/plugin-react'
import { defineConfig, type UserConfig } from 'vite'

const build: UserConfig = {
  esbuild: {
    jsxDev: false,
  },
  build: {
    lib: {
      entry: 'src/index.tsx',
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
  plugins: [react()],
  clearScreen: false,
  optimizeDeps: {
    entries: ['src/index.tsx'],
  },
  server: {
    host: '127.0.0.1',
    watch: {
      ignored: ['**/design/**', '**/dist/**', '**/native/**', '**/target/**'],
    },
  },
}

export default defineConfig(({ command }) =>
  command === 'serve' ? serve : build,
)
