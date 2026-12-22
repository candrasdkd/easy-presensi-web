import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

/** Satu nomor versi dengan app Android (diubah oleh scripts/rilis.sh di repo mobile). */
const VERSI = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version as string;

export default defineConfig(({ command }) => ({
  define: { __VERSI__: JSON.stringify(VERSI) },
  plugins: [
    react(),
    tailwindcss(),
    // HTTPS lokal (sertifikat buatan sendiri) supaya kamera bisa dibuka dari
    // iPhone di Wi-Fi yang sama: Safari hanya mengizinkan kamera di HTTPS.
    ...(command === 'serve' && process.env.HTTPS_LAN ? [basicSsl()] : []),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['ikon/favicon.png', 'ikon/apple.png'],
      manifest: {
        name: 'Easy Presensi',
        short_name: 'Presensi',
        description: 'Absensi pengajian dengan scan wajah',
        lang: 'id',
        start_url: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#fafaf9',
        theme_color: '#1f6f54',
        icons: [
          { src: '/ikon/192.png', sizes: '192x192', type: 'image/png' },
          { src: '/ikon/512.png', sizes: '512x512', type: 'image/png' },
          { src: '/ikon/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Aplikasi (HTML/JS/CSS) disimpan saat instal. Runtime & model wajah
        // yang besar (10–18 MB per file) disimpan saat pertama dipakai saja.
        globPatterns: ['**/*.{js,css,html,png,svg}'],
        globIgnores: ['litert/**', 'mediapipe/**', 'models/**'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/privasi/],
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/(litert|mediapipe|models)\//.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'mesin-wajah', expiration: { maxEntries: 40 } },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://storage.googleapis.com' && url.pathname.startsWith('/mediapipe-models/'),
            handler: 'CacheFirst',
            options: { cacheName: 'model-mediapipe', cacheableResponse: { statuses: [0, 200] }, expiration: { maxEntries: 5 } },
          },
        ],
      },
    }),
  ],
  server: { host: true },
}));
