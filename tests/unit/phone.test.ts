import { describe, expect, it } from 'vitest';
import { buildCalendar, DEFAULT_CALENDAR, fold, icsText } from '../../src/lib/calendar';
import { b64u, checkAssertion, derToRaw, hashPin, unb64u, validPin } from '../../src/lib/lock';
import type { StudyWeek } from '../../src/lib/types';

const week: StudyWeek = {
  format: 'grounded-study-week',
  version: 1,
  week: 1,
  start: '2027-01-04',
  end: '2027-01-10',
  label: 'Week 01',
  theme: 'Foundations',
  topics: [
    { id: 't1', stream: 'academic', subject: 'Financial Mathematics', title: 'What money later is worth today', goal: 'Discount, compound, compare.', day: '2027-01-04', steps: [], learn: [], facts: [], sources: [], questions: [] },
    { id: 't0', stream: 'academic', subject: 'Past', title: 'Old topic', goal: 'x', day: '2026-12-01', steps: [], learn: [], facts: [], sources: [], questions: [] },
  ],
};

describe('calendar alerts', () => {
  const now = new Date('2026-12-27T09:00:00Z');

  it('makes three daily check-ins and one alert per upcoming study topic, with private titles by default', () => {
    const { ics, count } = buildCalendar({ prefs: DEFAULT_CALENDAR, from: '2026-12-27', weeks: [week], appUrl: 'https://example.github.io/grounded/', now });
    expect(count).toBe(4);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(4);
    expect(ics.match(/RRULE:FREQ=DAILY/g)).toHaveLength(3);
    expect(ics).toContain('DTSTART:20261227T073000');
    expect(ics).toContain('DTSTART:20270104T160000');
    expect(ics).toContain('DTEND:20270104T164500');
    expect(ics).toContain('SUMMARY:Study time');
    expect(ics).not.toContain('What money later');
    expect(ics).not.toContain('Old topic'); // before "from"
    expect(ics).toContain('TRIGGER:PT0M');
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('names topics when private titles are off, and leaves out cleared times', () => {
    const { ics, count } = buildCalendar({ prefs: { ...DEFAULT_CALENDAR, afternoon: '', privateTitles: false }, from: '2026-12-27', weeks: [week], now });
    expect(count).toBe(3);
    expect(ics).toContain('SUMMARY:Morning check-in');
    expect(ics).not.toContain('Afternoon');
    expect(ics).toContain('SUMMARY:Study: What money later is worth today');
    expect(ics).not.toContain('URL:'); // no https address given
  });

  it('a study block that runs past midnight ends the next day', () => {
    const { ics } = buildCalendar({ prefs: { ...DEFAULT_CALENDAR, morning: '', afternoon: '', evening: '', study: '23:30', studyMinutes: 60 }, from: '2027-01-01', weeks: [week], now });
    expect(ics).toContain('DTEND:20270105T003000');
  });

  it('escapes text and folds long lines', () => {
    expect(icsText('a, b; c\\d\ne')).toBe('a\\, b\\; c\\\\d\\ne');
    const long = 'SUMMARY:' + 'é'.repeat(60);
    const folded = fold(long);
    expect(folded.split('\r\n ').join('')).toBe(long);
    expect(folded.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });
});

describe('app lock', () => {
  it('accepts 4 to 8 digit PINs only', () => {
    expect(validPin('1234')).toBe(true);
    expect(validPin('12345678')).toBe(true);
    expect(validPin('123')).toBe(false);
    expect(validPin('12a4')).toBe(false);
  });

  it('hashes a PIN the same way twice, and differently with another salt', async () => {
    const salt = unb64u(b64u(new Uint8Array(16).fill(7)));
    const a = await hashPin('2580', salt, 1000);
    expect(await hashPin('2580', salt, 1000)).toBe(a);
    expect(await hashPin('2581', salt, 1000)).not.toBe(a);
    expect(await hashPin('2580', unb64u(b64u(new Uint8Array(16).fill(8))), 1000)).not.toBe(a);
  });

  it('turns a DER signature into r‖s', () => {
    const r = new Uint8Array(33).fill(1);
    r[0] = 0; // leading zero, as DER adds for a high bit
    const s = new Uint8Array(31).fill(2);
    const der = new Uint8Array([0x30, 4 + r.length + s.length, 0x02, r.length, ...r, 0x02, s.length, ...s]);
    const raw = derToRaw(der);
    expect(raw.length).toBe(64);
    expect([...raw.slice(0, 32)].every((b) => b === 1)).toBe(true);
    expect(raw[32]).toBe(0);
    expect([...raw.slice(33)].every((b) => b === 2)).toBe(true);
  });

  it('checks a passkey answer: right signature, challenge, origin and Face ID flag', async () => {
    const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const spki = b64u(await crypto.subtle.exportKey('spki', keys.publicKey));
    const challenge = new Uint8Array(32).fill(9);
    const origin = 'https://example.github.io';
    const make = async (o: { challenge?: Uint8Array; origin?: string; flags?: number }) => {
      const client = new TextEncoder().encode(JSON.stringify({ type: 'webauthn.get', challenge: b64u(o.challenge ?? challenge), origin: o.origin ?? origin }));
      const auth = new Uint8Array(37);
      auth[32] = o.flags ?? 0x05;
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', client));
      const signed = new Uint8Array([...auth, ...hash]);
      const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, signed));
      // to DER
      const int = (b: Uint8Array) => {
        let v = [...b];
        while (v.length > 1 && v[0] === 0 && !(v[1] & 0x80)) v = v.slice(1);
        if (v[0] & 0x80) v = [0, ...v];
        return [0x02, v.length, ...v];
      };
      const body = [...int(raw.slice(0, 32)), ...int(raw.slice(32))];
      return { client, auth, sig: new Uint8Array([0x30, body.length, ...body]) };
    };
    const c = { publicKey: spki, alg: -7 };
    const good = await make({});
    expect(await checkAssertion(c, challenge, good.client, good.auth, good.sig, origin)).toBe(true);
    const wrongChallenge = await make({ challenge: new Uint8Array(32).fill(1) });
    expect(await checkAssertion(c, challenge, wrongChallenge.client, wrongChallenge.auth, wrongChallenge.sig, origin)).toBe(false);
    const wrongOrigin = await make({ origin: 'https://evil.example' });
    expect(await checkAssertion(c, challenge, wrongOrigin.client, wrongOrigin.auth, wrongOrigin.sig, origin)).toBe(false);
    const noFaceId = await make({ flags: 0x01 });
    expect(await checkAssertion(c, challenge, noFaceId.client, noFaceId.auth, noFaceId.sig, origin)).toBe(false);
    const tampered = await make({});
    tampered.auth[0] ^= 1;
    expect(await checkAssertion(c, challenge, tampered.client, tampered.auth, tampered.sig, origin)).toBe(false);
  });
});
