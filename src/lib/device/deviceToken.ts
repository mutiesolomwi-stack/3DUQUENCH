/**
 * Cryptographic Device Token Generation & Approximate Label Helpers.
 *
 * Security design:
 *  - Uses CSPRNG (`crypto.getRandomValues` with 256 bits of entropy).
 *  - NEVER relies on browser fingerprinting (no canvas, audio, font, or screen probing).
 *  - Only the SHA-256 hash (`deviceTokenHash`) is stored on the server/database.
 */

export const DEVICE_COOKIE_NAME = 'eq_device_token';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Generates an unpredictable 256-bit (64 hex chars) device token using CSPRNG.
 */
export function generateSecureDeviceToken(): string {
  const bytes = new Uint8Array(32);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
    return bytesToHex(bytes);
  }
  throw new Error('Cryptographically secure random generator is unavailable in this browser.');
}

/**
 * Generates a short session nonce used to enforce one active session per student at a time.
 */
export function generateSessionNonce(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
    return bytesToHex(bytes);
  }
  return Date.now().toString(16);
}

/**
 * Computes the SHA-256 hex digest of a raw device token so raw tokens
 * are never stored in Postgres or sent to staff views.
 */
export async function hashDeviceToken(rawToken: string): Promise<string> {
  const clean = rawToken.trim();
  const data = new TextEncoder().encode(clean);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', data);
    return bytesToHex(new Uint8Array(digest));
  }
  // Lightweight non-crypto fallback only for legacy insecure test origins
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < clean.length; i += 1) {
    const c = clean.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0') +
    (((h1 ^ h2) >>> 0).toString(16).padStart(8, '0')) +
    '0000000000000000000000000000000000000000'.slice(0, 40)
  );
}

/**
 * Derives a calm, approximate human-readable device label from User-Agent
 * without collecting any high-entropy fingerprinting signals.
 */
export function parseApproximateDeviceLabel(userAgent: string): string {
  const ua = userAgent || '';

  let platform = 'Device';
  if (/iPhone/i.test(ua)) platform = 'iPhone';
  else if (/iPad/i.test(ua)) platform = 'iPad';
  else if (/Android/i.test(ua)) {
    platform = /Mobile/i.test(ua) ? 'Android Phone' : 'Android Tablet';
  } else if (/Macintosh|Mac OS X/i.test(ua)) platform = 'Mac';
  else if (/Windows/i.test(ua)) platform = 'Windows PC';
  else if (/Linux/i.test(ua)) platform = 'Linux PC';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\//i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  return `${platform} · ${browser}`;
}

/**
 * Formats the exact Set-Cookie header value for server-side route handlers
 * (Next.js Route Handler / Express proxy) that issue HttpOnly cookies.
 */
export function formatHttpOnlyDeviceCookieHeader(token: string): string {
  const oneYearSeconds = 60 * 60 * 24 * 365;
  return `${DEVICE_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=${oneYearSeconds}`;
}
