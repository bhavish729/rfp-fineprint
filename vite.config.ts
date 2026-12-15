import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The browser only ever talks to this machine: Vite serves the UI and forwards /api to the Hono server.
export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173, proxy: { '/api': 'http://127.0.0.1:8787' } },
})
