import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { existsSync } from 'node:fs'

// GitHub Pages serves this from /motley-bowls/. Set BASE=/ for a custom domain later.
const base = process.env.BASE ?? '/motley-bowls/'

export default defineConfig({
  base,
  // Same Supabase project as Motley Pick'em, so with no .env of its own this reads the
  // family app's. Vite only ever exposes VITE_ variables to the bundle: the URL and the
  // anon key, both public by design. The service key is never VITE_ and never shipped.
  envDir: existsSync('.env') ? '.' : '../cfb-pickem',
  // static/ holds the vendored logos, the manifest and mock data.
  publicDir: 'static',
  plugins: [react()],
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0, // keep logos as real files so the service worker can cache them
  },
  server: { port: 5173, host: true },
})
