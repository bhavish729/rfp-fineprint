import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

// The browser only ever talks to this machine: Vite serves the UI and forwards /api to the Hono server.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./web', import.meta.url)) } }, // shadcn imports @/components/ui/...
  // VITE_PORT and PORT (the API's, same var the server reads) let each worktree run its own pair; strictPort so a clash fails loudly
  server: { host: '127.0.0.1', port: Number(process.env.VITE_PORT ?? 5173), strictPort: true, proxy: { '/api': `http://127.0.0.1:${process.env.PORT ?? 8787}` } },
})
