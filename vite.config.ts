import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { fileURLToPath, URL } from 'node:url';

// Tauri sets TAURI_ENV_PLATFORM while running `tauri dev` / `tauri build`.
const isTauri = !!process.env.TAURI_ENV_PLATFORM;
// SHARE_BUILD=1 makes a copy to give to friends: your own pictures (materials/arts) are left out.
// (scripts/share/build-share.mjs also blanks your Spotify Client ID for that build.)
const isShare = process.env.SHARE_BUILD === '1';
// PHONE=1 (npm run phone) serves the built web app over https to phones on your home network.
// https is what lets a phone's browser do the Spotify sign-in; the certificate is self-signed.
const isPhone = process.env.PHONE === '1';
export const PHONE_PORT = 5443;

export default defineConfig({
  plugins: [
    react(),
    isPhone && basicSsl({ name: 'rigbys-review' }),
    // The installable web app (PWA) is for browsers/mobile web only. Tauri ships its own files.
    !isTauri &&
      VitePWA({
        registerType: 'autoUpdate',
        // registered from src/main.tsx, and only in a plain browser: inside the Android app it would
        // keep serving an old copy of the app after an update
        injectRegister: null,
        includeAssets: ['icons/*.png', 'icons/*.svg'],
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,wasm,woff,woff2,mjs,json}'],
          maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
          // the text recognition and archive engines (8 MB) are fetched, and kept, the first time a file needs them
          globIgnores: ['**/engines/**'],
          runtimeCaching: [{
            urlPattern: ({ sameOrigin, url }: { sameOrigin: boolean; url: URL }) => sameOrigin && url.pathname.includes('/engines/'),
            handler: 'CacheFirst',
            // count up when the files in public/engines change
            options: { cacheName: 'engines-2', cacheableResponse: { statuses: [200] } },
          }],
        },
        manifest: {
          name: "Rigby's Review",
          short_name: "Rigby's Review",
          description: 'Turns your own files into lessons, quizzes and flashcards',
          theme_color: '#657A59',
          background_color: '#F5F1E6',
          display: 'standalone',
          icons: [
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          ],
        },
      }),
  ].filter(Boolean),
  resolve: {
    alias: {
      '@user-arts': fileURLToPath(new URL(isShare ? './scripts/share/no-arts' : './materials/arts', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  // 127.0.0.1 (not "localhost") is required by Spotify for loopback redirect URIs.
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  ...(isPhone ? { preview: { host: true, port: PHONE_PORT, strictPort: true } } : {}),
  clearScreen: false,
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
  },
  test: {
    environment: 'node', testTimeout: 20000,
    include: ['tests/**/*.test.ts'],
  },
} as any);
