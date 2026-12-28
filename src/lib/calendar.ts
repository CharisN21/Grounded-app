// Reminders as calendar alerts. Grounded writes an .ics file on the device; the phone's own Calendar
// then shows the alerts on the Lock Screen and in its widgets. No server and no notification permission.

import type { StudyWeek } from './types';
import { isValidLocalDate, type LocalDate } from './date';

export interface CalendarPrefs {
  morning: string; // "HH:mm" or '' for none
  afternoon: string;
  evening: string;
  study: string; // time of the day's study block, or '' for none
  studyMinutes: number;
  /** Plain titles ("Grounded") that say nothing about what the alert is for. */
  privateTitles: boolean;
}

export const DEFAULT_CALENDAR: CalendarPrefs = {
  morning: '07:30',
  afternoon: '13:00',
  evening: '20:30',
  study: '16:00',
  studyMinutes: 45,
  privateTitles: true,
};

const SLOTS = [
  { key: 'morning', title: 'Morning check-in' },
  { key: 'afternoon', title: 'Afternoon check-in' },
  { key: 'evening', title: 'Evening check-in' },
] as const;

const validTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const ymd = (d: LocalDate) => d.replace(/-/g, '');
const hm = (t: string) => t.replace(':', '') + '00';

function addMinutes(t: string, min: number): { time: string; nextDay: boolean } {
  const [h, m] = t.split(':').map(Number);
  const total = h * 60 + m + min;
  return { time: `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`, nextDay: total >= 24 * 60 };
}

function nextDayOf(d: LocalDate): LocalDate {
  const [y, m, day] = d.split('-').map(Number);
  const n = new Date(y, m - 1, day + 1);
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

/** RFC 5545 text: escape \ ; , and newlines. */
export const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Lines longer than 75 octets are folded with CRLF + space. */
export function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let cur = '';
  let len = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (len + n > (parts.length ? 74 : 75)) {
      parts.push(cur);
      cur = '';
      len = 0;
    }
    cur += ch;
    len += n;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

function event(o: { uid: string; stamp: string; date: LocalDate; start: string; minutes: number; title: string; rrule?: string; url?: string; note?: string }): string[] {
  const end = addMinutes(o.start, o.minutes);
  return [
    'BEGIN:VEVENT',
    `UID:${o.uid}`,
    `DTSTAMP:${o.stamp}`,
    // Floating times: the phone shows them at this clock time wherever it is.
    `DTSTART:${ymd(o.date)}T${hm(o.start)}`,
    `DTEND:${ymd(end.nextDay ? nextDayOf(o.date) : o.date)}T${hm(end.time)}`,
    ...(o.rrule ? [`RRULE:${o.rrule}`] : []),
    `SUMMARY:${icsText(o.title)}`,
    ...(o.note ? [`DESCRIPTION:${icsText(o.note)}`] : []),
    ...(o.url ? [`URL:${o.url}`] : []),
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsText(o.title)}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
  ];
}

export interface CalendarInput {
  prefs: CalendarPrefs;
  from: LocalDate; // first day of the daily check-in alerts
  weeks: StudyWeek[]; // study topics with their days
  appUrl?: string; // https address of the app, so an alert can open it
  now?: Date;
}

export function buildCalendar({ prefs, from, weeks, appUrl, now = new Date() }: CalendarInput): { ics: string; count: number } {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const url = appUrl && /^https:\/\/\S+$/.test(appUrl) ? appUrl : undefined;
  const lines: string[] = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Grounded//Reminders//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Grounded'];
  let count = 0;

  if (isValidLocalDate(from)) {
    for (const s of SLOTS) {
      const t = prefs[s.key];
      if (!validTime(t)) continue;
      lines.push(...event({ uid: `grounded-${s.key}@grounded.local`, stamp, date: from, start: t, minutes: 10, title: prefs.privateTitles ? 'Grounded' : s.title, rrule: 'FREQ=DAILY', url }));
      count++;
    }
  }

  if (validTime(prefs.study) && prefs.studyMinutes > 0) {
    for (const w of weeks) {
      for (const t of w.topics) {
        if (!isValidLocalDate(t.day) || t.day < from) continue;
        lines.push(
          ...event({
            uid: `grounded-study-${w.week}-${t.id}@grounded.local`,
            stamp,
            date: t.day,
            start: prefs.study,
            minutes: prefs.studyMinutes,
            title: prefs.privateTitles ? 'Study time' : `Study: ${t.title}`,
            note: prefs.privateTitles ? undefined : `${t.subject}. ${t.goal}`,
            url: url && `${url}#/learn?tab=week`,
          }),
        );
        count++;
      }
    }
  }

  lines.push('END:VCALENDAR');
  return { ics: lines.map(fold).join('\r\n') + '\r\n', count };
}
