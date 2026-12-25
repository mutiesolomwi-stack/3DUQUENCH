/**
 * Privacy-respecting Device Detection Utility.
 *
 * Uses standard browser signals (`navigator.userAgentData` Client Hints when available
 * plus `navigator.userAgent`) to derive a human-friendly device label and category
 * (Mobile / Tablet / Desktop) without any browser fingerprinting.
 *
 * Security note: This metadata is strictly for user-facing display and teacher review.
 * Access control ALWAYS relies on the CSPRNG device token + server-side SHA-256 hash check.
 */

export type DeviceType = 'Mobile' | 'Tablet' | 'Desktop';

export interface DetectedDeviceInfo {
  deviceType: DeviceType;
  browserName: string;
  osName: string;
  modelName: string;
  displayName: string;
  userAgent: string;
}

interface NavigatorUADataBrand {
  brand: string;
  version: string;
}

interface NavigatorUAData {
  brands?: NavigatorUADataBrand[];
  mobile?: boolean;
  platform?: string;
  getHighEntropyValues?: (hints: string[]) => Promise<{
    model?: string;
    platform?: string;
    platformVersion?: string;
  }>;
}

/**
 * Common Android model codes seen across Kenyan secondary schools mapped to readable names.
 */
const MODEL_MAP: Array<[RegExp, string]> = [
  [/^SM-A04/i, 'Samsung Galaxy A04'],
  [/^SM-A05/i, 'Samsung Galaxy A05'],
  [/^SM-A06/i, 'Samsung Galaxy A06'],
  [/^SM-A12/i, 'Samsung Galaxy A12'],
  [/^SM-A13/i, 'Samsung Galaxy A13'],
  [/^SM-A14/i, 'Samsung Galaxy A14'],
  [/^SM-A15/i, 'Samsung Galaxy A15'],
  [/^SM-A16/i, 'Samsung Galaxy A16'],
  [/^SM-A23/i, 'Samsung Galaxy A23'],
  [/^SM-A24/i, 'Samsung Galaxy A24'],
  [/^SM-A25/i, 'Samsung Galaxy A25'],
  [/^SM-A32/i, 'Samsung Galaxy A32'],
  [/^SM-A34/i, 'Samsung Galaxy A34'],
  [/^SM-A35/i, 'Samsung Galaxy A35'],
  [/^SM-A52/i, 'Samsung Galaxy A52'],
  [/^SM-A54/i, 'Samsung Galaxy A54'],
  [/^SM-A55/i, 'Samsung Galaxy A55'],
  [/^SM-T22/i, 'Samsung Galaxy Tab A7 Lite'],
  [/^SM-X20/i, 'Samsung Galaxy Tab A8'],
  [/^SM-X21/i, 'Samsung Galaxy Tab A9+'],
  [/^SM-S9/i, 'Samsung Galaxy S Series'],
  [/^SM-/i, 'Samsung Galaxy'],
  [/^TECNO\s+([A-Z0-9-]+)/i, 'Tecno $1'],
  [/^TECNO/i, 'Tecno Phone'],
  [/^Infinix\s+([A-Z0-9-]+)/i, 'Infinix $1'],
  [/^Infinix/i, 'Infinix Phone'],
  [/^itel\s+([A-Z0-9-]+)/i, 'Itel $1'],
  [/^itel/i, 'Itel Phone'],
  [/^Redmi\s+([A-Za-z0-9 ]+)/i, 'Redmi $1'],
  [/^POCO\s+([A-Za-z0-9 ]+)/i, 'POCO $1'],
  [/^Pixel\s+([0-9A-Za-z]+)/i, 'Google Pixel $1'],
  [/^CPH\d+/i, 'OPPO Phone'],
  [/^RMX\d+/i, 'realme Phone'],
  [/^M\d{4}[A-Z0-9]+/i, 'Xiaomi / Redmi'],
];

function formatModelCode(rawModel: string): string {
  const clean = rawModel.trim().replace(/\s+/g, ' ');
  if (!clean || clean.toLowerCase() === 'k') return '';
  for (const [pattern, replacement] of MODEL_MAP) {
    if (pattern.test(clean)) {
      return clean.replace(pattern, replacement).trim();
    }
  }
  if (/^Build\//i.test(clean) || clean.length < 3) return '';
  return clean.slice(0, 42);
}

function detectBrowser(ua: string, uaData?: NavigatorUAData): string {
  if (/SamsungBrowser\//i.test(ua)) return 'Samsung Internet';
  if (/EdgA?\//i.test(ua)) return 'Edge';
  if (/OPR\/|Opera/i.test(ua)) return 'Opera';
  if (/Firefox\/|FxiOS\//i.test(ua)) return 'Firefox';
  if (/CriOS\//i.test(ua)) return 'Chrome';
  if (/Chrome\//i.test(ua) && !/Edg|OPR|SamsungBrowser/i.test(ua)) {
    const braveHint = uaData?.brands?.some((b) => /Brave/i.test(b.brand));
    return braveHint ? 'Brave' : 'Chrome';
  }
  if (/Safari\//i.test(ua) && !/Chrome|CriOS|FxiOS|Edg|OPR/i.test(ua)) return 'Safari';
  return 'Browser';
}

function detectOs(ua: string, platformHint?: string): string {
  const p = (platformHint || '').toLowerCase();
  if (/iPhone|iPod/i.test(ua)) return 'iOS';
  if (/iPad/i.test(ua) || (p.includes('mac') && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1)) {
    return 'iPadOS';
  }
  if (/Android/i.test(ua) || p.includes('android')) return 'Android';
  if (/CrOS/i.test(ua) || p.includes('chrome os')) return 'ChromeOS';
  if (/Windows/i.test(ua) || p.includes('win')) return 'Windows';
  if (/Macintosh|Mac OS X/i.test(ua) || p.includes('mac')) return 'macOS';
  if (/Linux/i.test(ua) || p.includes('linux')) return 'Linux';
  return 'OS';
}

function detectDeviceType(ua: string, osName: string, mobileHint?: boolean): DeviceType {
  if (osName === 'iPadOS' || /iPad|Tablet|SM-T|SM-X|PlayBook|Silk/i.test(ua)) {
    return 'Tablet';
  }
  if (/Android/i.test(ua) && !/Mobile/i.test(ua)) {
    return 'Tablet';
  }
  if (mobileHint === true || /iPhone|iPod|Android.*Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    return 'Mobile';
  }
  return 'Desktop';
}

function extractModelFromUserAgent(ua: string, osName: string, deviceType: DeviceType): string {
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua) || osName === 'iPadOS') return 'iPad';
  if (/iPod/i.test(ua)) return 'iPod';

  // Extract Android device model token: "; <Model> Build/"
  const androidMatch = ua.match(/Android\s+[\d.]+;\s*(?:[a-z]{2}-[a-z]{2};\s*)?([^;)]+?)(?:\s+Build\/|\))/i);
  if (androidMatch?.[1]) {
    const formatted = formatModelCode(androidMatch[1]);
    if (formatted) return formatted;
  }

  if (osName === 'Android') return deviceType === 'Tablet' ? 'Android Tablet' : 'Android Phone';
  if (osName === 'ChromeOS') return 'Chromebook';
  if (osName === 'Windows') return 'Windows PC';
  if (osName === 'macOS') return 'Mac';
  if (osName === 'Linux') return 'Linux PC';
  return deviceType === 'Mobile' ? 'Mobile Device' : deviceType === 'Tablet' ? 'Tablet' : 'Computer';
}

/**
 * Synchronous device detection using `navigator.userAgent` and low-entropy Client Hints.
 */
export function detectCurrentDevice(customUserAgent?: string): DetectedDeviceInfo {
  const ua =
    customUserAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : 'Unknown');
  const uaData =
    !customUserAgent && typeof navigator !== 'undefined'
      ? (navigator as Navigator & { userAgentData?: NavigatorUAData }).userAgentData
      : undefined;

  const browserName = detectBrowser(ua, uaData);
  const osName = detectOs(ua, uaData?.platform);
  const deviceType = detectDeviceType(ua, osName, uaData?.mobile);
  const modelName = extractModelFromUserAgent(ua, osName, deviceType);
  const displayName = `${modelName} · ${browserName}`;

  return {
    deviceType,
    browserName,
    osName,
    modelName,
    displayName,
    userAgent: ua,
  };
}

/**
 * Enhanced async device detection that reads standard high-entropy Client Hints
 * (`model`, `platform`) when supported by the browser (e.g., Chrome on Android)
 * so labels like "Samsung Galaxy A14 · Chrome" appear instead of generic "Android Phone".
 */
export async function detectCurrentDeviceAsync(): Promise<DetectedDeviceInfo> {
  const base = detectCurrentDevice();
  if (typeof navigator === 'undefined') return base;

  const uaData = (navigator as Navigator & { userAgentData?: NavigatorUAData }).userAgentData;
  if (!uaData?.getHighEntropyValues) return base;

  try {
    const hints = await uaData.getHighEntropyValues(['model', 'platform']);
    const osName = hints.platform ? detectOs(base.userAgent, hints.platform) : base.osName;
    const hintModel = hints.model ? formatModelCode(hints.model) : '';
    const modelName = hintModel || base.modelName;
    const deviceType = detectDeviceType(base.userAgent, osName, uaData.mobile);

    return {
      ...base,
      osName,
      modelName,
      deviceType,
      displayName: `${modelName} · ${base.browserName}`,
    };
  } catch {
    return base;
  }
}
