import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // relative asset URLs: works at howiskrishna.com and at whereiskrishnanow.github.io/howiskrishna/
  base: './',
  plugins: [react()],
  server: { port: 5175, strictPort: true },
  // three.js (the desktop cards' WebGL, src/lib/glCards.ts) is its own lazy-loaded chunk, ~540 kB
  build: { chunkSizeWarningLimit: 600 },
})
