import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

// Every package is a devDependency, so it is bundled into the build:
// the installed app ships no node_modules and starts faster.
export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    plugins: [react()]
  }
})
