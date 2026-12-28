import { afterEach, describe, expect, it } from 'vitest';
import { dayPart, experimentStatus, greeting, isValidLocalDate, nowTimestamp, parseLocalDate, toLocalDate, datesInRange } from '../../src/lib/date';

const ORIG_TZ = process.env.TZ;
afterEach(() => {
  process.env.TZ = ORIG_TZ;
});

describe('greeting', () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 18, h, m);
  it('morning 05:00–11:59', () => {
    expect(greeting('Charis', at(5))).toBe('Good morning, Charis.');
    expect(greeting('Charis', at(11, 59))).toBe('Good morning, Charis.');
  });
  it('afternoon 12:00–16:59', () => {
    expect(greeting('Charis', at(12))).toBe('Good afternoon, Charis.');
    expect(greeting('Charis', at(16, 59))).toBe('Good afternoon, Charis.');
  });
  it('evening 17:00–04:59', () => {
    expect(greeting('Charis', at(17))).toBe('Good evening, Charis.');
    expect(greeting('Charis', at(23, 30))).toBe('Good evening, Charis.');
    expect(greeting('Charis', at(0, 10))).toBe('Good evening, Charis.');
    expect(dayPart(at(4, 59))).toBe('evening');
  });
});

describe('local calendar dates', () => {
  it('uses the local date, not UTC, late at night in Nairobi (UTC+3)', () => {
    process.env.TZ = 'Africa/Nairobi';
    // 00:30 on Dec 19 in Nairobi is still Dec 18 in UTC
    const d = new Date(2026, 11, 19, 0, 30);
    expect(d.toISOString().slice(0, 10)).toBe('2026-12-18');
    expect(toLocalDate(d)).toBe('2026-12-19');
    expect(nowTimestamp(d)).toBe('2026-12-19T00:30:00.000+03:00');
  });
  it('uses the local date west of UTC too', () => {
    process.env.TZ = 'America/Los_Angeles';
    const d = new Date(2026, 11, 18, 20, 0); // 04:00 UTC next day
    expect(d.toISOString().slice(0, 10)).toBe('2026-12-19');
    expect(toLocalDate(d)).toBe('2026-12-18');
  });
  it('parses a local date as local midnight in any zone', () => {
    for (const tz of ['Africa/Nairobi', 'America/New_York', 'Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
      process.env.TZ = tz;
      expect(toLocalDate(parseLocalDate('2026-12-18'))).toBe('2026-12-18');
    }
  });
  it('a stored localDate never changes when the device zone changes', () => {
    process.env.TZ = 'Africa/Nairobi';
    const stored = toLocalDate(new Date(2026, 11, 19, 0, 30));
    process.env.TZ = 'America/Los_Angeles';
    expect(stored).toBe('2026-12-19');
    expect(experimentStatus('2026-12-18', '2026-12-31', stored).dayNumber).toBe(2);
  });
  it('validates dates', () => {
    expect(isValidLocalDate('2026-12-18')).toBe(true);
    expect(isValidLocalDate('2026-02-30')).toBe(false);
    expect(isValidLocalDate('18/12/2026')).toBe(false);
  });
});

describe('experiment day number', () => {
  it('Dec 18 is day 1 of 14 and Dec 31 is day 14', () => {
    expect(experimentStatus('2026-12-18', '2026-12-31', '2026-12-18')).toMatchObject({ phase: 'during', dayNumber: 1, totalDays: 14 });
    expect(experimentStatus('2026-12-18', '2026-12-31', '2026-12-31')).toMatchObject({ phase: 'during', dayNumber: 14 });
  });
  it('before and after', () => {
    expect(experimentStatus('2026-12-18', '2026-12-31', '2026-12-15')).toMatchObject({ phase: 'before', daysUntilStart: 3 });
    expect(experimentStatus('2026-12-18', '2026-12-31', '2027-01-02')).toMatchObject({ phase: 'after' });
  });
  it('is not shifted by daylight-saving transitions', () => {
    process.env.TZ = 'America/New_York';
    expect(experimentStatus('2027-03-10', '2027-03-20', '2027-03-15').dayNumber).toBe(6);
    expect(datesInRange('2027-03-13', '2027-03-15')).toEqual(['2027-03-13', '2027-03-14', '2027-03-15']);
  });
});
