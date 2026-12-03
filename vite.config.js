import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base './' makes the app work on any GitHub Pages address
export default defineConfig({
  plugins: [react()],
  base: './',
})
