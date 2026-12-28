import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(({mode}) => {
  const pkgPath = path.resolve(__dirname, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as { version?: string };
  const appVersion = pkg.version || '1.0.0';
  const builtAt = new Date().toISOString();
  const buildId = `eduquench-v${appVersion}-${builtAt.replace(/[:.]/g, '-')}`;

  // Load env from .env* files plus host process env (e.g. Vercel Supabase integration)
  const fileEnv = loadEnv(mode, process.cwd(), '');
  const pickPublicEnv = (...keys: string[]) => {
    for (const key of keys) {
      const val = process.env[key] || fileEnv[key];
      if (val && val.trim()) return val.trim();
    }
    return '';
  };

  // ONLY public client-safe Supabase URL & anon/publishable key (never service_role/DB secrets)
  const publicSupabaseUrl = pickPublicEnv(
    'VITE_SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_URL',
    'SUPABASE_URL'
  );
  const publicSupabaseKey = pickPublicEnv(
    'VITE_SUPABASE_PUBLISHABLE_KEY',
    'VITE_SUPABASE_ANON_KEY',
    'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    'SUPABASE_PUBLISHABLE_KEY',
    'SUPABASE_ANON_KEY'
  );

  return {
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
      __BUILD_ID__: JSON.stringify(buildId),
      __BUILD_TIME__: JSON.stringify(builtAt),
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(publicSupabaseUrl),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(publicSupabaseKey),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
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
        injectManifest: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,webmanifest}'],
          globIgnores: ['**/version.json'],
        },
        devOptions: {
          enabled: true,
          type: 'module',
          navigateFallback: '/index.html',
        },
      }),
      // Emit uncached build version marker so installed PWAs can verify deployments reliably
      {
        name: 'emit-build-version',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          if (!fs.existsSync(distDir)) return;
          fs.writeFileSync(
            path.join(distDir, 'version.json'),
            JSON.stringify({ appVersion, version: buildId, builtAt }, null, 2)
          );
        },
      },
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
