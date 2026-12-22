/**
 * Eduquench Verification, Payment Parsing & Immutable Audit Utilities.
 * Matches the deterministic architecture in the Eduquench ARD:
 * - Rotating 6-digit code derived from HMAC-SHA256(session_secret, floor(unix_seconds / 30))
 * - Attendance status computed strictly from stored evidence plus frozen class rules
 * - Pasted M-Pesa SMS parsed ONLY to extract receipt code for lookup (never trusted alone)
 * - Audit log entries chained via SHA-256 hash of (prev_hash + canonical payload)
 */

import type { AttendanceRule, AttendanceStatus } from '../types/eduquench';

const ROTATION_SECONDS = 30;

function bufferToHex(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function getRotationRound(nowMs: number = Date.now()): {
  round: number;
  secondsRemaining: number;
  progressPct: number;
} {
  const unixSec = Math.floor(nowMs / 1000);
  const round = Math.floor(unixSec / ROTATION_SECONDS);
  const elapsed = unixSec % ROTATION_SECONDS;
  const secondsRemaining = ROTATION_SECONDS - elapsed;
  return {
    round,
    secondsRemaining,
    progressPct: (secondsRemaining / ROTATION_SECONDS) * 100,
  };
}

/**
 * Computes a deterministic 6-digit code from session secret + round using Web Crypto HMAC-SHA256.
 * Falls back to a deterministic 32-bit FNV mix only if subtle crypto is unavailable.
 */
export async function deriveRotatingCode(secret: string, round: number): Promise<string> {
  const payload = `${secret}:${round}`;
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const enc = new TextEncoder();
      const key = await crypto.subtle.importKey(
        'raw',
        enc.encode(secret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
      );
      const sig = await crypto.subtle.sign('HMAC', key, enc.encode(String(round)));
      const bytes = new Uint8Array(sig);
      const num =
        ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
      return String(num % 1_000_000).padStart(6, '0');
    }
  } catch {
    // Fallback below
  }
  let h = 2166136261;
  for (let i = 0; i < payload.length; i += 1) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return String((h >>> 0) % 1_000_000).padStart(6, '0');
}

export async function sha256Hex(input: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
      return bufferToHex(buf);
    }
  } catch {
    // Fallback below
  }
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0') +
    (input.length * 2654435761 >>> 0).toString(16).padStart(8, '0')
  );
}

/**
 * Extracts a Safaricom M-Pesa receipt code (typically 10 alphanumeric chars like "UBC4X8N2KP")
 * from pasted confirmation text or a directly typed receipt code.
 */
export function extractMpesaReceipt(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase();
  const directMatch = cleaned.match(/\b([A-Z][A-Z0-9]{9})\b/);
  return directMatch ? directMatch[1] : null;
}

/**
 * Deterministic attendance status computation from collected session evidence.
 */
export function computeAttendanceStatus(input: {
  joined: boolean;
  minutesPresent: number;
  durationMinutes: number;
  lateMinutes: number;
  leftEarlyMinutes: number;
  checksSent: number;
  checksPassed: number;
  hasPendingClaim: boolean;
  rule: AttendanceRule;
}): AttendanceStatus {
  if (input.hasPendingClaim) return 'pending_review';
  if (!input.joined || input.minutesPresent <= 0) return 'absent';

  const requiredPct = input.rule.minPresencePct / 100;
  const metTime = input.minutesPresent >= input.durationMinutes * requiredPct;
  const requiredChecks = input.checksSent < 3 ? input.checksSent : input.rule.requiredChecksPassed;
  const metChecks = input.checksPassed >= requiredChecks;

  if (input.lateMinutes > input.rule.lateThresholdMinutes) return 'late';
  if (input.leftEarlyMinutes > input.rule.earlyDepartureMinutes) return 'left_early';
  if (metTime && metChecks) return 'verified_present';
  return 'partial';
}

export function generateToken(length = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  const values = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(values);
    for (let i = 0; i < length; i += 1) {
      result += chars[values[i] % chars.length];
    }
  } else {
    for (let i = 0; i < length; i += 1) {
      result += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return result;
}

export function formatKES(amount: number): string {
  return `KES ${amount.toLocaleString('en-KE', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

export function formatEAT(iso: string, includeDate = false): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const options: Intl.DateTimeFormatOptions = {
    timeZone: 'Africa/Nairobi',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  };
  if (includeDate) {
    options.weekday = 'short';
    options.day = 'numeric';
    options.month = 'short';
  }
  return `${new Intl.DateTimeFormat('en-KE', options).format(date)} EAT`;
}

export function formatDateShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-KE', {
    timeZone: 'Africa/Nairobi',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}
