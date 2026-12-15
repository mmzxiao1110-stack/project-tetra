import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
const page = (name) => resolve(import.meta.dirname, `${name}.html`)

export default defineConfig({
  // Relative paths: the same build runs on the web and inside the desktop app.
  base: './',
  plugins: [react(), tailwindcss()],
  // A new id each build: links carry it, so the desktop app's web view never shows a cached page.
  define: { __APP_VERSION__: JSON.stringify(version), __BUILD__: JSON.stringify(process.env.TETRA_BUILD || Date.now().toString(36)) },
  build: {
    rollupOptions: { input: { main: page('index'), terminal: page('terminal') } },
  },
})
