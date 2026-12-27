/**
 * Shared application version & runtime platform metadata.
 * Exposes non-sensitive identifiers only (never API keys, tokens, or secrets).
 */

declare const __APP_VERSION__: string | undefined;
declare const __BUILD_ID__: string | undefined;
declare const __BUILD_TIME__: string | undefined;

export const APP_VERSION =
  typeof __APP_VERSION__ !== 'undefined' && __APP_VERSION__ ? __APP_VERSION__ : '1.0.0';

export const BUILD_ID =
  typeof __BUILD_ID__ !== 'undefined' && __BUILD_ID__
    ? __BUILD_ID__
    : `eduquench-v${APP_VERSION}-dev`;

export const BUILD_TIME =
  typeof __BUILD_TIME__ !== 'undefined' && __BUILD_TIME__
    ? __BUILD_TIME__
    : 'dev-runtime';

export const EXPECTED_SW_VERSION = 'eduquench-sw-v3';

export type ClientPlatformId =
  | 'android_pwa'
  | 'android_browser'
  | 'ios_pwa'
  | 'ios_browser'
  | 'desktop_pwa'
  | 'desktop_browser';

export interface ClientPlatformInfo {
  id: ClientPlatformId;
  label: string;
  displayMode: 'standalone' | 'browser';
  viewportWidth: number;
  online: boolean;
}

export function detectClientPlatform(): ClientPlatformInfo {
  if (typeof window === 'undefined') {
    return {
      id: 'desktop_browser',
      label: 'Server / SSR',
      displayMode: 'browser',
      viewportWidth: 0,
      online: true,
    };
  }

  const ua = window.navigator.userAgent.toLowerCase();
  const isAndroid = /android/.test(ua);
  const isTouchMac =
    ua.includes('macintosh') &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1;
  const isIOS = /iphone|ipad|ipod/.test(ua) || isTouchMac;

  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  const displayMode: 'standalone' | 'browser' = isStandalone ? 'standalone' : 'browser';

  let id: ClientPlatformId = 'desktop_browser';
  let label = 'Desktop / Laptop Web Browser';

  if (isAndroid) {
    id = isStandalone ? 'android_pwa' : 'android_browser';
    label = isStandalone
      ? 'Android Installed App (PWA / Standalone)'
      : 'Android Web Browser';
  } else if (isIOS) {
    id = isStandalone ? 'ios_pwa' : 'ios_browser';
    label = isStandalone ? 'iOS Installed App (PWA / Standalone)' : 'iOS Web Browser';
  } else if (isStandalone) {
    id = 'desktop_pwa';
    label = 'Desktop Installed App (PWA / Standalone)';
  }

  return {
    id,
    label,
    displayMode,
    viewportWidth: window.innerWidth,
    online: navigator.onLine,
  };
}

/**
 * Returns only the public Supabase project hostname (never keys or query strings).
 */
export function getSafeSupabaseHost(url: string): string {
  if (!url) return 'Not configured (local mode)';
  try {
    return new URL(url).host;
  } catch {
    return 'Invalid URL configured';
  }
}
