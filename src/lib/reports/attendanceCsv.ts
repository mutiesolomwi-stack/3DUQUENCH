/**
 * Isomorphic CSV generation utility for Eduquench attendance reports.
 * Safe for both Express (`server.ts`) and browser runtimes (no DOM/jsPDF imports).
 */

export interface StudentAttendanceCsvRow {
  date: string;
  classTitle: string;
  sessionTitle: string;
  status: string;
  timePresent: string;
  checksPassed: string;
}

export interface ClassAttendanceCsvRow {
  studentName: string;
  admissionNo: string;
  status: string;
  joinTime: string;
  checksPassed: string;
  override: 'Yes' | 'No';
}

export const STUDENT_ATTENDANCE_HEADERS = [
  'Date',
  'Class',
  'Session',
  'Status',
  'Time Present',
  'Checks Passed',
] as const;

export const CLASS_ATTENDANCE_HEADERS = [
  'Student Name',
  'Admission Number',
  'Status',
  'Join Time',
  'Checks Passed',
  'Override (Yes/No)',
] as const;

/**
 * Neutralizes spreadsheet formula injection (Excel / Calc / Sheets) by prefixing
 * cells starting with `=`, `+`, `-`, `@`, tab, or CR with a single quote.
 */
export function sanitizeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const trimmedStart = raw.replace(/^\s+/, '');
  if (
    /^[=+\-@\t\r]/.test(raw) ||
    (trimmedStart.length > 0 && /^[=+\-@]/.test(trimmedStart))
  ) {
    return `'${raw}`;
  }
  return raw;
}

function escapeCsvCell(value: unknown): string {
  return `"${sanitizeCsvCell(value).replace(/"/g, '""')}"`;
}

/**
 * Serializes headers and rows into RFC 4180 UTF-8 CSV with a BOM so Excel
 * opens Kenyan/Unicode names cleanly without garbled characters.
 */
export function buildCsvString(params: {
  headers: readonly string[];
  rows: (string | number | null | undefined)[][];
}): string {
  const lines = [
    params.headers.map(escapeCsvCell).join(','),
    ...params.rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

/**
 * Builds a clean hyphenated filename in East Africa Time, e.g.:
 * `Grade9-East-Attendance-27-Dec-2026.csv`
 */
export function buildAttendanceCsvFilename(label: string, date: Date = new Date()): string {
  const slug = label
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Nairobi',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).formatToParts(date);

  const day = parts.find((p) => p.type === 'day')?.value || '01';
  const month = parts.find((p) => p.type === 'month')?.value || 'Jan';
  const year = parts.find((p) => p.type === 'year')?.value || '2026';

  return `${slug || 'Attendance'}-Attendance-${day}-${month}-${year}.csv`;
}

export function buildStudentAttendanceCsv(rows: StudentAttendanceCsvRow[]): string {
  return buildCsvString({
    headers: STUDENT_ATTENDANCE_HEADERS,
    rows: rows.map((r) => [
      r.date,
      r.classTitle,
      r.sessionTitle,
      r.status,
      r.timePresent,
      r.checksPassed,
    ]),
  });
}

export function buildClassAttendanceCsv(rows: ClassAttendanceCsvRow[]): string {
  return buildCsvString({
    headers: CLASS_ATTENDANCE_HEADERS,
    rows: rows.map((r) => [
      r.studentName,
      r.admissionNo,
      r.status,
      r.joinTime,
      r.checksPassed,
      r.override,
    ]),
  });
}

/** Formats an ISO timestamp as EAT date (e.g. "27 Dec 2026"). */
export function formatEatDateLabel(iso: string | undefined | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Nairobi',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

/** Formats an ISO timestamp as EAT time (e.g. "09:30 EAT"). */
export function formatEatTimeLabel(iso: string | undefined | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const t = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Nairobi',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
  return `${t} EAT`;
}

/** Triggers a browser download for a generated CSV string. */
export function triggerCsvDownload(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
