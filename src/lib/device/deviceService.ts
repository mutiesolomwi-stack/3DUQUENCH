import {
  generateSecureDeviceToken,
  hashDeviceToken,
  parseApproximateDeviceLabel,
} from './deviceToken';
import { getStoredDeviceToken, setStoredDeviceToken } from './indexedDbStore';

export interface DeviceIdentity {
  token: string;
  tokenHash: string;
  deviceName: string;
  userAgent: string;
  isNewlyGenerated: boolean;
}

/**
 * Loads the persisted CSPRNG device token from IndexedDB or mints a fresh
 * 256-bit token on first visit. Returns both the raw token (to send ONLY to
 * the server RPC for verification) and its SHA-256 hash.
 *
 * NOTE on HttpOnly cookies:
 *  - In pure Vite SPA mode, browser JS cannot set `HttpOnly` cookies.
 *  - When mounted behind a Next.js 16 Route Handler or Express endpoint,
 *    call `formatHttpOnlyDeviceCookieHeader(token)` on the server response so
 *    the same token is mirrored in an HttpOnly, Secure, SameSite=None,
 *    Partitioned cookie for stronger defense-in-depth alongside IndexedDB.
 */
export async function getOrCreateDeviceIdentity(): Promise<DeviceIdentity> {
  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : 'Unknown';
  const deviceName = parseApproximateDeviceLabel(userAgent);

  let token = await getStoredDeviceToken();
  let isNewlyGenerated = false;

  if (!token) {
    token = generateSecureDeviceToken();
    await setStoredDeviceToken(token);
    isNewlyGenerated = true;
  }

  const tokenHash = await hashDeviceToken(token);
  return {
    token,
    tokenHash,
    deviceName,
    userAgent,
    isNewlyGenerated,
  };
}

/**
 * Generates and stores a brand-new 256-bit token in IndexedDB.
 * Used exclusively by the "Test new device" reviewer control to genuinely
 * simulate opening the student account on a second unregistered phone.
 */
export async function rotateSimulatedNewDeviceIdentity(): Promise<DeviceIdentity> {
  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : 'Unknown';
  const deviceName = `${parseApproximateDeviceLabel(userAgent)} (Second device)`;
  const token = generateSecureDeviceToken();
  await setStoredDeviceToken(token);
  const tokenHash = await hashDeviceToken(token);
  return {
    token,
    tokenHash,
    deviceName,
    userAgent,
    isNewlyGenerated: true,
  };
}
