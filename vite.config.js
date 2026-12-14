import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { existsSync } from 'node:fs'

// GitHub Pages serves this from /motley-bowls/. Set BASE=/ for a custom domain later.
const base = process.env.BASE ?? '/motley-bowls/'

/**
 * Preload the fonts the first screen draws in, so text arrives in its own face rather than
 * swapping in from a system font. Only the upright faces: the italic and Anton are for
 * screens further in, and are fetched when first used. Build only; dev has no bundle.
 */
const PRELOAD = /\/(archivo-latin-wdth-normal|inter-latin-wght-normal|big-shoulders-display-latin-(800|900)-normal)-[^/]+\.woff2$/
function preloadFonts() {
  return {
    name: 'preload-fonts',
    apply: 'build',
    transformIndexHtml(html, ctx) {
      const files = Object.keys(ctx.bundle || {}).filter((f) => PRELOAD.test('/' + f))
      return files.map((f) => ({
        tag: 'link',
        attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: base + f, crossorigin: '' },
        injectTo: 'head',
      }))
    },
  }
}

export default defineConfig({
  base,
  // Same Supabase project as Motley Pick'em, so with no .env of its own this reads the
  // family app's. Vite only ever exposes VITE_ variables to the bundle: the URL and the
  // anon key, both public by design. The service key is never VITE_ and never shipped.
  envDir: existsSync('.env') ? '.' : '../cfb-pickem',
  // static/ holds the vendored logos, the manifest and mock data.
  publicDir: 'static',
  plugins: [react(), preloadFonts()],
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0, // keep logos as real files so the service worker can cache them
  },
  server: { port: 5173, host: true },
})
