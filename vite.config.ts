import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: [
          'offline.html',
          'apple-touch-icon.png',
          'favicon-64.png',
          'favicon-light.png',
          'favicon-dark-64.png',
          'favicon-dark.png',
          'icon-192.png',
          'icon-192-dark.png',
          'icon-maskable-512.png',
        ],
        manifest: {
          id: '/',
          name: 'Eduquench — Verified Online Attendance',
          short_name: 'Eduquench',
          description:
            'Verified online attendance, M-Pesa class access, and offline schedule viewing for Kenyan secondary schools.',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait-primary',
          theme_color: '#0B3D91',
          background_color: '#ebeae6',
          lang: 'en-KE',
          categories: ['education', 'productivity'],
          icons: [
            {
              src: '/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/favicon-light.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: 'Class Schedule',
              short_name: 'Schedule',
              description: 'View upcoming classes in EAT',
              url: '/?tab=dashboard',
              icons: [{src: '/icon-192.png', sizes: '192x192', type: 'image/png'}],
            },
            {
              name: 'Attendance & Reports',
              short_name: 'Reports',
              description: 'Review attendance history and exports',
              url: '/?tab=reports',
              icons: [{src: '/icon-192.png', sizes: '192x192', type: 'image/png'}],
            },
            {
              name: 'Notifications',
              short_name: 'Alerts',
              description: 'Check class reminders and updates',
              url: '/?tab=notifications',
              icons: [{src: '/icon-192.png', sizes: '192x192', type: 'image/png'}],
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: false,
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,webmanifest}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/offline\.html$/],
          runtimeCaching: [
            // Google Fonts stylesheet: serve cached immediately, refresh in background
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'eduquench-google-fonts-css',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {statuses: [0, 200]},
              },
            },
            // Google Fonts binary font files: immutable, cache-first
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'eduquench-google-fonts-files',
                expiration: {
                  maxEntries: 24,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {statuses: [0, 200]},
              },
            },
            // Supabase REST reads: Upcoming classes, sessions & enrollments (4s timeout for slow 3G)
            {
              urlPattern: ({url, request}) =>
                request.method === 'GET' &&
                /\/rest\/v1\/(sessions|classes|enrollments|organizations)/i.test(url.pathname),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'eduquench-api-schedule',
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {statuses: [0, 200]},
              },
            },
            // Supabase REST reads: Attendance history & overrides
            {
              urlPattern: ({url, request}) =>
                request.method === 'GET' &&
                /\/rest\/v1\/(attendance_records|attendance_overrides)/i.test(url.pathname),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'eduquench-api-attendance',
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {statuses: [0, 200]},
              },
            },
            // Supabase REST reads: Payment & receipt status
            {
              urlPattern: ({url, request}) =>
                request.method === 'GET' && /\/rest\/v1\/payments/i.test(url.pathname),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'eduquench-api-payments',
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {statuses: [0, 200]},
              },
            },
            // Critical local/static images and icons
            {
              urlPattern: /\.(?:png|jpg|jpeg|svg|webp|ico)$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'eduquench-images',
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {statuses: [0, 200]},
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
          navigateFallback: '/index.html',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
