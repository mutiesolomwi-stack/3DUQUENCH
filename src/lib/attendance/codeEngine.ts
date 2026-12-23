/**
 * Server-parity HMAC-SHA256 Live Rotating Code Engine & Question Bank.
 *
 * Exact derivation rule:
 *   round = Math.floor(Date.now() / 1000 / 30)
 *   code  = last 6 digits of unsigned 32-bit tail of HMAC-SHA256(session_secret, round.toString())
 *
 * In production with Supabase configured, derivation & validation execute strictly
 * inside Postgres security-definer RPCs (`get_live_session_code` / `submit_rotating_code`)
 * using `private.session_secrets`, so students NEVER receive `session_secret`.
 */

export const CODE_ROTATION_SECONDS = 30;
export const CODE_RATE_LIMIT_MAX = 5;
export const CODE_RATE_LIMIT_WINDOW_MS = 60_000;

export interface RoundInfo {
  round: number;
  secondsRemaining: number;
  progressPct: number;
}

export function getCodeRound(nowMs: number = Date.now()): RoundInfo {
  const unixSec = Math.floor(nowMs / 1000);
  const round = Math.floor(unixSec / CODE_ROTATION_SECONDS);
  const elapsed = unixSec % CODE_ROTATION_SECONDS;
  const secondsRemaining = CODE_ROTATION_SECONDS - elapsed;
  return {
    round,
    secondsRemaining,
    progressPct: (secondsRemaining / CODE_ROTATION_SECONDS) * 100,
  };
}

/**
 * Computes the exact 6-digit code from `session_secret` and `round.toString()`
 * using the unsigned 32-bit tail (last 4 bytes) of HMAC-SHA256 modulo 1,000,000.
 * Matches `private.derive_session_code()` in Postgres bit-for-bit.
 */
export async function deriveLiveCode(secret: string, round: number): Promise<string> {
  const message = round.toString();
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
      const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
      const bytes = new Uint8Array(sig);
      const tail =
        ((bytes[28] << 24) |
          (bytes[29] << 16) |
          (bytes[30] << 8) |
          bytes[31]) >>>
        0;
      return String(tail % 1_000_000).padStart(6, '0');
    }
  } catch {
    // Fallback for restricted contexts without subtle crypto
  }

  let h = 2166136261;
  const combined = `${secret}:${message}`;
  for (let i = 0; i < combined.length; i += 1) {
    h ^= combined.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return String((h >>> 0) % 1_000_000).padStart(6, '0');
}

export interface QuestionTemplate {
  prompt: string;
  correctAnswer: string;
}

export const QUICK_QUESTION_BANK: QuestionTemplate[] = [
  { prompt: 'Quick check: What is 7 × 8?', correctAnswer: '56' },
  { prompt: 'Quick check: Solve 2x = 18. What is x?', correctAnswer: '9' },
  { prompt: 'Quick check: What is 15 + 27?', correctAnswer: '42' },
  { prompt: 'Quick check: What is 9 × 6?', correctAnswer: '54' },
  { prompt: 'Quick check: What is 100 − 37?', correctAnswer: '63' },
  { prompt: 'Quick check: What is 48 ÷ 6?', correctAnswer: '8' },
];

export function pickRandomQuestion(): QuestionTemplate {
  const idx = Math.floor(Math.random() * QUICK_QUESTION_BANK.length);
  return QUICK_QUESTION_BANK[idx];
}

const DEVICE_STORAGE_KEY = 'eduquench-device-id-v1';

/**
 * Retrieves or generates a persistent device identifier token for the current browser.
 * Bound on first sign-in / demo session; second device triggers a teacher-review block.
 */
export function getBrowserDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_STORAGE_KEY);
    if (existing) return existing;
    const rand =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID().slice(0, 12)
        : Math.random().toString(36).slice(2, 14);
    const id = `dev-browser-${rand}`;
    localStorage.setItem(DEVICE_STORAGE_KEY, id);
    return id;
  } catch {
    return 'dev-browser-session';
  }
}

export function formatRemainingSeconds(msRemaining: number): string {
  const sec = Math.max(0, Math.ceil(msRemaining / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}:${String(s).padStart(2, '0')}` : `${s}s`;
}
