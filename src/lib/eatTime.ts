/**
 * East Africa Time (Africa/Nairobi, fixed UTC+03:00 — no Daylight Saving Time)
 * conversion and scheduling helpers for Eduquench.
 */

export const EAT_TIME_ZONE = 'Africa/Nairobi';
export const EAT_OFFSET_STR = '+03:00';

/**
 * Converts a local EAT calendar date (`YYYY-MM-DD`) and time (`HH:mm`) into a UTC ISO string.
 */
export function eatDateTimeToIso(dateStr: string, timeStr: string): string {
  const safeTime = timeStr.length === 5 ? `${timeStr}:00` : timeStr;
  const parsed = new Date(`${dateStr}T${safeTime}${EAT_OFFSET_STR}`);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid EAT date/time: ${dateStr} ${timeStr}`);
  }
  return parsed.toISOString();
}

/**
 * Extracts `YYYY-MM-DD` in Africa/Nairobi from an ISO timestamp.
 */
export function isoToEatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: EAT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

/**
 * Extracts 24-hour `HH:mm` in Africa/Nairobi from an ISO timestamp.
 */
export function isoToEatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '16:00';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: EAT_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const rawHour = parts.find((p) => p.type === 'hour')?.value ?? '16';
  const hour = rawHour === '24' ? '00' : rawHour;
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${hour}:${minute}`;
}

/**
 * Returns today's date string (`YYYY-MM-DD`) in Africa/Nairobi.
 */
export function getTodayEatDate(): string {
  return isoToEatDate(new Date().toISOString());
}

/**
 * Adds `days` to a `YYYY-MM-DD` date string without timezone drift.
 */
export function addCalendarDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  const yy = utc.getUTCFullYear();
  const mm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utc.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Day of week (0 = Sunday .. 6 = Saturday) for a `YYYY-MM-DD` date string.
 */
export function getDayOfWeek(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export interface RecurringSlot {
  date: string;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
}

/**
 * Generates single or weekly recurring EAT lesson slots.
 * Days of week use 0=Sun, 1=Mon, ..., 6=Sat.
 */
export function generateSessionSlots(input: {
  date: string;
  startTime: string;
  endTime: string;
  isRecurring: boolean;
  daysOfWeek: number[];
  weeksCount: number;
}): RecurringSlot[] {
  const startBase = eatDateTimeToIso(input.date, input.startTime);
  const endBase = eatDateTimeToIso(input.date, input.endTime);
  const durationMinutes = Math.max(
    1,
    Math.round((new Date(endBase).getTime() - new Date(startBase).getTime()) / 60000)
  );

  if (!input.isRecurring || input.daysOfWeek.length === 0) {
    return [{ date: input.date, startsAt: startBase, endsAt: endBase, durationMinutes }];
  }

  const daySet = new Set(input.daysOfWeek);
  const totalDays = Math.max(1, Math.min(12, input.weeksCount)) * 7;
  const slots: RecurringSlot[] = [];

  for (let offset = 0; offset < totalDays; offset += 1) {
    const candidate = addCalendarDays(input.date, offset);
    if (daySet.has(getDayOfWeek(candidate))) {
      slots.push({
        date: candidate,
        startsAt: eatDateTimeToIso(candidate, input.startTime),
        endsAt: eatDateTimeToIso(candidate, input.endTime),
        durationMinutes,
      });
    }
  }

  return slots;
}

export function formatEatDateHeading(dateStr: string): string {
  const iso = eatDateTimeToIso(dateStr, '12:00');
  return new Intl.DateTimeFormat('en-KE', {
    timeZone: EAT_TIME_ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
}

export function formatEatRange(startsAt: string, endsAt: string): string {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return '';
  const fmt = new Intl.DateTimeFormat('en-KE', {
    timeZone: EAT_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `${fmt.format(start)} – ${fmt.format(end)} EAT`;
}

export function formatMonthLabel(year: number, monthIndex: number): string {
  return new Intl.DateTimeFormat('en-KE', {
    timeZone: EAT_TIME_ZONE,
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(year, monthIndex, 15, 9, 0)));
}

/**
 * Builds Monday-first calendar cells for a given year/monthIndex (0–11).
 */
export function buildMonthCalendarCells(
  year: number,
  monthIndex: number
): { date: string; dayNumber: number; inMonth: boolean }[] {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1));
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  // Convert Sun=0..Sat=6 to Mon=0..Sun=6
  const startOffset = (firstDay.getUTCDay() + 6) % 7;

  const cells: { date: string; dayNumber: number; inMonth: boolean }[] = [];
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  for (let i = 0; i < totalCells; i += 1) {
    const dayDelta = i - startOffset;
    const cellDate = new Date(Date.UTC(year, monthIndex, 1 + dayDelta));
    const yy = cellDate.getUTCFullYear();
    const mm = String(cellDate.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(cellDate.getUTCDate()).padStart(2, '0');
    cells.push({
      date: `${yy}-${mm}-${dd}`,
      dayNumber: cellDate.getUTCDate(),
      inMonth: cellDate.getUTCMonth() === monthIndex,
    });
  }
  return cells;
}

export const WEEKDAY_OPTIONS: { day: number; short: string; label: string }[] = [
  { day: 1, short: 'Mon', label: 'Monday' },
  { day: 2, short: 'Tue', label: 'Tuesday' },
  { day: 3, short: 'Wed', label: 'Wednesday' },
  { day: 4, short: 'Thu', label: 'Thursday' },
  { day: 5, short: 'Fri', label: 'Friday' },
  { day: 6, short: 'Sat', label: 'Saturday' },
  { day: 0, short: 'Sun', label: 'Sunday' },
];
