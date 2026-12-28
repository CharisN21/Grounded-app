/**
 * Device-local date & time utilities.
 *
 * Rules that keep entries on the right day:
 *  - A "local date" is a plain calendar string, YYYY-MM-DD, computed from the
 *    device's local clock (never via toISOString(), which converts to UTC).
 *  - A "timestamp" is the exact moment (ISO string with the device's UTC offset),
 *    stored separately. Changing time zone later never rewrites localDate.
 *  - Local dates are parsed back as local midnight, never as UTC.
 */
import { addDays, differenceInCalendarDays, format } from 'date-fns';

export type LocalDate = string; // YYYY-MM-DD

const pad = (n: number) => String(n).padStart(2, '0');

export function toLocalDate(d: Date = new Date()): LocalDate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseLocalDate(s: LocalDate): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function isValidLocalDate(s: unknown): s is LocalDate {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return toLocalDate(parseLocalDate(s)) === s;
}

/** ISO 8601 timestamp including the device's offset, e.g. 2026-12-18T07:30:00.000+03:00 */
export function nowTimestamp(d: Date = new Date()): string {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off);
  return (
    `${toLocalDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.` +
    `${String(d.getMilliseconds()).padStart(3, '0')}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local time';
  } catch {
    return 'Local time';
  }
}

export type DayPart = 'morning' | 'afternoon' | 'evening';

/** 05:00–11:59 morning · 12:00–16:59 afternoon · 17:00–04:59 evening */
export function dayPart(d: Date = new Date()): DayPart {
  const h = d.getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  return 'evening';
}

export function greeting(name: string, d: Date = new Date()): string {
  const who = name.trim() ? `, ${name.trim()}` : '';
  return `Good ${dayPart(d)}${who}.`;
}

export function formatLongDate(d: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(d);
}

export function formatTime(d: Date): string {
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(d);
}

export function formatShortDate(s: LocalDate): string {
  return format(parseLocalDate(s), 'EEE d MMM');
}

export function formatDayLabel(s: LocalDate): string {
  const today = toLocalDate();
  const diff = differenceInCalendarDays(parseLocalDate(today), parseLocalDate(s));
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return format(parseLocalDate(s), 'EEEE d MMMM yyyy');
}

/** Time-of-day text for a stored timestamp, shown as it was recorded (wall-clock). */
export function timeFromTimestamp(ts: string | undefined): string {
  if (!ts) return '';
  const m = /T(\d{2}):(\d{2})/.exec(ts);
  if (!m) return '';
  const h = Number(m[1]);
  const mm = m[2];
  const suffix = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mm} ${suffix}`;
}

/** Hour (0–23) as recorded on the device's wall clock when the timestamp was made. */
export function hourFromTimestamp(ts: string | undefined): number | null {
  if (!ts) return null;
  const m = /T(\d{2}):/.exec(ts);
  return m ? Number(m[1]) : null;
}

export interface ExperimentStatus {
  phase: 'before' | 'during' | 'after';
  dayNumber: number; // 1-based, clamped for display only during the experiment
  totalDays: number;
  daysUntilStart: number;
}

export function experimentStatus(start: LocalDate, end: LocalDate, today: LocalDate = toLocalDate()): ExperimentStatus {
  const s = parseLocalDate(start);
  const e = parseLocalDate(end);
  const t = parseLocalDate(today);
  const totalDays = Math.max(1, differenceInCalendarDays(e, s) + 1);
  const offset = differenceInCalendarDays(t, s);
  if (offset < 0) return { phase: 'before', dayNumber: 0, totalDays, daysUntilStart: -offset };
  if (offset >= totalDays) return { phase: 'after', dayNumber: totalDays, totalDays, daysUntilStart: 0 };
  return { phase: 'during', dayNumber: offset + 1, totalDays, daysUntilStart: 0 };
}

export function datesInRange(start: LocalDate, end: LocalDate): LocalDate[] {
  const out: LocalDate[] = [];
  let d = parseLocalDate(start);
  const e = parseLocalDate(end);
  let guard = 0;
  while (d <= e && guard < 3700) {
    out.push(toLocalDate(d));
    d = addDays(d, 1);
    guard++;
  }
  return out;
}

export function inRange(date: LocalDate, start: LocalDate, end: LocalDate): boolean {
  return date >= start && date <= end; // lexical compare works for YYYY-MM-DD
}

export function minutesBetween(startIso: string, endIso: string): number {
  return Math.max(0, Math.round((new Date(endIso).getTime() - new Date(startIso).getTime()) / 60000));
}
