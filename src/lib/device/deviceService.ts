import {
  detectCurrentDeviceAsync,
  type DeviceType,
} from './deviceDetect';
import {
  generateSecureDeviceToken,
  hashDeviceToken,
} from './deviceToken';
import { getStoredDeviceToken, setStoredDeviceToken } from './indexedDbStore';

export interface DeviceIdentity {
  token: string;
  tokenHash: string;
  deviceName: string;
  deviceType: DeviceType;
  browserName: string;
  osName: string;
  modelName: string;
  userAgent: string;
  isNewlyGenerated: boolean;
  cookieSynced: boolean;
}

/**
 * Best-effort sync of the CSPRNG device token into an HttpOnly cookie via the
 * Express server endpoint (`/api/device/cookie`). Falls back quietly when
 * offline or running in static preview mode so IndexedDB keeps the PWA resilient.
 */
async function syncDeviceTokenCookie(token: string): Promise<boolean> {
  if (typeof fetch === 'undefined') return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    const res = await fetch('/api/device/cookie', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    if (!res.ok) return false;
    const data = (await res.json().catch(() => ({}))) as { hasCookie?: boolean };
    return Boolean(data.hasCookie);
  } catch {
    return false;
  }
}

/**
 * Checks whether the browser currently carries an HttpOnly device cookie without
 * exposing the raw cookie value to JavaScript.
 */
export async function checkServerDeviceCookie(): Promise<{
  hasCookie: boolean;
  tokenHashPrefix?: string;
}> {
  if (typeof fetch === 'undefined') return { hasCookie: false };
  try {
    const res = await fetch('/api/device/cookie', {
      method: 'GET',
      credentials: 'same-origin',
    });
    if (!res.ok) return { hasCookie: false };
    return (await res.json()) as { hasCookie: boolean; tokenHashPrefix?: string };
  } catch {
    return { hasCookie: false };
  }
}

/**
 * Loads the persisted CSPRNG device token from IndexedDB or mints a fresh
 * 256-bit token on first visit. Automatically detects the current device name,
 * type (Mobile / Tablet / Desktop), and browser, and mirrors the token into an
 * HttpOnly server cookie when online.
 */
export async function getOrCreateDeviceIdentity(): Promise<DeviceIdentity> {
  const detected = await detectCurrentDeviceAsync();

  let token = await getStoredDeviceToken();
  let isNewlyGenerated = false;

  if (!token) {
    token = generateSecureDeviceToken();
    await setStoredDeviceToken(token);
    isNewlyGenerated = true;
  }

  const [tokenHash, cookieSynced] = await Promise.all([
    hashDeviceToken(token),
    syncDeviceTokenCookie(token),
  ]);

  return {
    token,
    tokenHash,
    deviceName: detected.displayName,
    deviceType: detected.deviceType,
    browserName: detected.browserName,
    osName: detected.osName,
    modelName: detected.modelName,
    userAgent: detected.userAgent,
    isNewlyGenerated,
    cookieSynced,
  };
}

/**
 * Generates and stores a brand-new 256-bit token in IndexedDB and updates the
 * HttpOnly cookie. Used by the "Test new device" reviewer control to genuinely
 * simulate opening the student account on a second unregistered device.
 */
export async function rotateSimulatedNewDeviceIdentity(): Promise<DeviceIdentity> {
  const detected = await detectCurrentDeviceAsync();
  const deviceName = `${detected.displayName} (Second device)`;
  const token = generateSecureDeviceToken();
  await setStoredDeviceToken(token);

  const [tokenHash, cookieSynced] = await Promise.all([
    hashDeviceToken(token),
    syncDeviceTokenCookie(token),
  ]);

  return {
    token,
    tokenHash,
    deviceName,
    deviceType: detected.deviceType,
    browserName: detected.browserName,
    osName: detected.osName,
    modelName: detected.modelName,
    userAgent: detected.userAgent,
    isNewlyGenerated: true,
    cookieSynced,
  };
}
