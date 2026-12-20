import { defineConfig } from 'vite'

export default defineConfig({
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
})
