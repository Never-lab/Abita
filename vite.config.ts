import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png'],
      manifest: {
        name: 'Abita — Gestione familiare',
        short_name: 'Abita',
        description: 'Spesa, dispensa, scadenze e task di casa in un unico posto.',
        lang: 'it',
        theme_color: '#1e6b52',
        background_color: '#faf5ee',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest,woff2}'],
        // Lo scanner ZXing è grande e serve di rado: fuori dal precache,
        // in cache runtime al primo uso (niente ~480 kB al primo avvio).
        // Stesso discorso per pdfjs-dist (lettura PDF dei volantini).
        globIgnores: [
          '**/BarcodeScanner-*.js',
          '**/pdfFlyer-*.js',
          '**/pdf-*.js',
          '**/pdf.worker*.mjs',
          '**/ocrFlyer-*.js',
          '**/tesseract/**',
        ],
        runtimeCaching: [
          {
            urlPattern: /BarcodeScanner-.*\.js$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'scanner-chunk',
              expiration: { maxEntries: 4, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
          {
            urlPattern: /(pdfFlyer|pdf)-[A-Za-z0-9_-]+\.js$|pdf\.worker.*\.mjs$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'flyer-pdf',
              expiration: { maxEntries: 6, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
          {
            // NetworkFirst: una risposta errata messa in cache in passato
            // (es. HTML intercettato durante un redeploy) non deve restare
            // servita all'infinito come farebbe CacheFirst.
            urlPattern: /\/tesseract\/|ocrFlyer-[A-Za-z0-9_-]+\.js$/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'flyer-ocr-v2',
              networkTimeoutSeconds: 15,
              expiration: { maxEntries: 12, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
        ],
        navigateFallback: '/index.html',
      },
    }),
  ],
  server: { host: true, port: 5173 },
})
