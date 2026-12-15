import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

// The browser only ever talks to this machine: Vite serves the UI and forwards /api to the Hono server.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  publicDir: 'web/public', // the persona avatars: illustrations that ship with the app, nothing fetched from the internet
  resolve: { alias: { '@': fileURLToPath(new URL('./web', import.meta.url)) } }, // shadcn imports @/components/ui/...
  // VITE_PORT and API_PORT (not PORT: preview tools set PORT to the UI port) let each worktree run its own pair; strictPort so a clash fails loudly
  server: { host: '127.0.0.1', port: Number(process.env.VITE_PORT ?? 5173), strictPort: true, proxy: { '/api': `http://127.0.0.1:${process.env.API_PORT ?? 8787}` } },
})
