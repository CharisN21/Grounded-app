import { useEffect, useState } from 'react';
import { BellRing, CalendarPlus, Lock, ScanFace } from 'lucide-react';
import { Button, Card, CardTitle, ConfirmButton, Segmented, toast } from '../components/ui';
import { updateProfile, db } from '../lib/db';
import { toLocalDate } from '../lib/date';
import { download } from '../lib/export';
import { loadBundledPlan, mergePlan } from '../lib/study';
import { buildCalendar, DEFAULT_CALENDAR, type CalendarPrefs } from '../lib/calendar';
import { biometricAvailable, biometricName, LOCK_DELAYS, makePin, readLock, registerBiometric, validPin, writeLock, type LockConfig } from '../lib/lock';
import { lockNow } from './LockGate';
import type { UserProfile } from '../lib/types';

const timeInput = 'h-11 rounded-xl bg-surface-2/70 px-3 text-ink';

// ───────────────────────────── App lock ─────────────────────────────

function useLock() {
  const [c, setC] = useState<LockConfig | null>(() => readLock());
  useEffect(() => {
    const f = () => setC(readLock());
    window.addEventListener('grounded:lock-changed', f);
    return () => window.removeEventListener('grounded:lock-changed', f);
  }, []);
  return c;
}

export function LockCard() {
  const config = useLock();
  const [bioOk, setBioOk] = useState(false);
  const [setting, setSetting] = useState(false);
  const name = biometricName();
  useEffect(() => {
    void biometricAvailable().then(setBioOk);
  }, []);

  const addBio = async () => {
    if (!config) return;
    try {
      writeLock({ ...config, ...(await registerBiometric()) });
      toast(`${name} is on`);
    } catch {
      toast(`${name} was not set up`);
    }
  };

  return (
    <Card data-testid="lock-card">
      <CardTitle>
        <span className="inline-flex items-center gap-2">
          <Lock className="size-5 text-ink-3" aria-hidden /> App lock
        </span>
      </CardTitle>
      <p className="text-[14.5px] text-ink-2 mb-4">
        Locks Grounded when you leave it, and hides it in the app switcher. Unlock with {bioOk ? name : 'Face ID on iPhone'} or a PIN. It all happens on this device and nothing is sent anywhere. This is a privacy screen: it doesn't encrypt your entries.
      </p>

      {!config && !setting && <Button onClick={() => setSetting(true)}>Set up the lock</Button>}
      {!config && setting && <LockSetup bioOk={bioOk} name={name} onDone={() => setSetting(false)} />}

      {config && (
        <div className="space-y-4">
          <p className="text-[15px]" data-testid="lock-status">
            <strong className="font-medium">On.</strong> {config.credId ? `${name} and your PIN unlock it.` : 'Your PIN unlocks it.'}
          </p>
          <Segmented
            label="Lock again after"
            value={String(config.minutes)}
            onChange={(v) => writeLock({ ...config, minutes: Number(v) })}
            options={LOCK_DELAYS.map((m) => ({ value: String(m), label: m === 0 ? 'Right away' : `${m} min` }))}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={lockNow}>
              <Lock className="size-4" aria-hidden /> Lock now
            </Button>
            {!config.credId && bioOk && (
              <Button variant="secondary" size="sm" onClick={() => void addBio()}>
                <ScanFace className="size-4" aria-hidden /> Use {name}
              </Button>
            )}
            {config.credId && (
              <Button variant="ghost" size="sm" onClick={() => writeLock({ ...config, credId: null, publicKey: null, alg: null })}>
                Stop using {name}
              </Button>
            )}
            <ConfirmButton onConfirm={() => writeLock(null)} confirmText="Turn the lock off?">
              Turn off
            </ConfirmButton>
          </div>
          <p className="text-[13.5px] text-ink-3">Forgot your PIN and can't use {name}? The only way in is to clear this site's data, which deletes your entries, and then restore your latest backup. So keep backups.</p>
        </div>
      )}
    </Card>
  );
}

function LockSetup({ bioOk, name, onDone }: { bioOk: boolean; name: string; onDone: () => void }) {
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [bio, setBio] = useState(true);
  const [minutes, setMinutes] = useState('1');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validPin(pin)) return setError('Use 4 to 8 digits.');
    if (pin !== again) return setError("The two PINs don't match.");
    setBusy(true);
    setError('');
    let passkey: Pick<LockConfig, 'credId' | 'publicKey' | 'alg'> = { credId: null, publicKey: null, alg: null };
    if (bioOk && bio) {
      try {
        passkey = await registerBiometric();
      } catch {
        toast(`${name} was not set up. Your PIN works.`);
      }
    }
    writeLock({ v: 1, ...passkey, ...(await makePin(pin)), minutes: Number(minutes) });
    setBusy(false);
    toast('Lock is on');
    onDone();
  };

  const pinInput = 'w-40 h-11 rounded-xl bg-surface-2/70 px-3 text-ink text-[18px] tracking-[0.3em]';
  return (
    <form onSubmit={save} className="space-y-4" data-testid="lock-setup">
      <div className="flex flex-wrap gap-4">
        <label className="flex flex-col gap-1 text-[14px] text-ink-2">
          New PIN (4 to 8 digits)
          <input type="password" inputMode="numeric" autoComplete="new-password" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} className={pinInput} />
        </label>
        <label className="flex flex-col gap-1 text-[14px] text-ink-2">
          PIN again
          <input type="password" inputMode="numeric" autoComplete="new-password" maxLength={8} value={again} onChange={(e) => setAgain(e.target.value.replace(/\D/g, ''))} className={pinInput} />
        </label>
      </div>
      {bioOk && (
        <label className="flex items-center gap-3 text-[15px]">
          <input type="checkbox" checked={bio} onChange={(e) => setBio(e.target.checked)} className="size-5 accent-[var(--sage-strong)]" />
          Also unlock with {name}
        </label>
      )}
      <Segmented
        label="Lock again after"
        value={minutes}
        onChange={setMinutes}
        options={LOCK_DELAYS.map((m) => ({ value: String(m), label: m === 0 ? 'Right away' : `${m} min` }))}
      />
      <p role="alert" className="text-[14px] text-clay min-h-[1.2em]">
        {error}
      </p>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          Turn on the lock
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

// ───────────────────────────── Phone reminders ─────────────────────────────

const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** Times passed in a link from the Home Screen app (whose storage Safari can't see). */
function prefsFromLink(): CalendarPrefs | null {
  const q = new URLSearchParams(location.hash.split('?')[1] || '').get('cal');
  if (!q) return null;
  try {
    const p = { ...DEFAULT_CALENDAR, ...(JSON.parse(q) as Partial<CalendarPrefs>) };
    const t = (x: unknown) => (typeof x === 'string' && /^(([01]\d|2[0-3]):[0-5]\d)?$/.test(x) ? x : '');
    return { morning: t(p.morning), afternoon: t(p.afternoon), evening: t(p.evening), study: t(p.study), studyMinutes: [30, 45, 60, 90].includes(Number(p.studyMinutes)) ? Number(p.studyMinutes) : 45, privateTitles: p.privateTitles !== false };
  } catch {
    return null;
  }
}

export function PhoneRemindersCard({ profile }: { profile: UserProfile }) {
  const [linked, setLinked] = useState<CalendarPrefs | null>(() => prefsFromLink());
  const saved = JSON.stringify({ ...DEFAULT_CALENDAR, ...profile.calendar });
  // Shown at once, saved right after: a control never jumps back while the database catches up.
  const [local, setLocal] = useState<CalendarPrefs>(() => JSON.parse(saved));
  useEffect(() => setLocal(JSON.parse(saved)), [saved]);
  const prefs: CalendarPrefs = linked ?? local;
  const set = (patch: Partial<CalendarPrefs>) => {
    if (linked) return setLinked({ ...linked, ...patch });
    const next = { ...local, ...patch };
    setLocal(next);
    void updateProfile({ calendar: next });
  };
  const [busy, setBusy] = useState(false);
  const inApp = standalone();
  const safariLink = `${location.origin}${location.pathname}#/settings?cal=${encodeURIComponent(JSON.stringify(prefs))}`;

  const make = async () => {
    setBusy(true);
    try {
      let weeks: ReturnType<typeof mergePlan>['files'][number][] = [];
      try {
        const base = await loadBundledPlan();
        const added = await db.studyWeeks.toArray();
        weeks = Object.values(mergePlan(base, added.map((a) => a.data)).files);
      } catch {
        /* no study plan: check-in alerts only */
      }
      const appUrl = location.protocol === 'https:' ? location.origin + location.pathname : undefined;
      const { ics, count } = buildCalendar({ prefs, from: toLocalDate(), weeks, appUrl });
      if (!count) return toast('Choose at least one time first');
      download('grounded-reminders.ics', ics, 'text/calendar');
      toast(`${count} alert${count === 1 ? '' : 's'} ready to add`);
    } finally {
      setBusy(false);
    }
  };

  const slots: { key: keyof CalendarPrefs; label: string }[] = [
    { key: 'morning', label: 'Morning check-in' },
    { key: 'afternoon', label: 'Afternoon check-in' },
    { key: 'evening', label: 'Evening check-in' },
    { key: 'study', label: 'Study block' },
  ];

  return (
    <Card data-testid="phone-reminders">
      <CardTitle>
        <span className="inline-flex items-center gap-2">
          <BellRing className="size-5 text-ink-3" aria-hidden /> Phone reminders
        </span>
      </CardTitle>
      <p className="text-[14.5px] text-ink-2 mb-4">
        Grounded makes a calendar file with your check-ins (every day) and each study topic (on its day). Your phone's Calendar then alerts you, even when Grounded is closed, and its widget shows what's next on your Home and Lock Screen. Nothing goes through a server.
      </p>
      <div className="grid grid-cols-2 gap-3 mb-4">
        {slots.map((s) => (
          <label key={s.key} className="flex flex-col gap-1 text-[14px] text-ink-2">
            {s.label}
            <input type="time" value={prefs[s.key] as string} onChange={(e) => set({ [s.key]: e.target.value })} className={timeInput} aria-label={`${s.label} time`} />
          </label>
        ))}
      </div>
      <Segmented
        label="Study block length"
        value={String(prefs.studyMinutes)}
        onChange={(v) => set({ studyMinutes: Number(v) })}
        options={[30, 45, 60, 90].map((m) => ({ value: String(m), label: `${m} min` }))}
      />
      <label className="flex items-start gap-3 text-[15px] mt-4">
        <input type="checkbox" checked={prefs.privateTitles} onChange={(e) => set({ privateTitles: e.target.checked })} className="size-5 mt-0.5 accent-[var(--sage-strong)]" />
        <span>
          Private titles
          <span className="block text-[13.5px] text-ink-3">Alerts just say "Grounded" or "Study time", so the Lock Screen shows nothing personal. Turn off to see the topic's name.</span>
        </span>
      </label>
      <p className="text-[13.5px] text-ink-3 mt-1">Clear a time to leave that alert out.</p>
      {linked && <p className="mt-3 text-[14px] text-sage-strong" data-testid="cal-from-link">Using the times you set in the Grounded app.</p>}
      <div className="flex flex-wrap gap-2 mt-4">
        <Button onClick={() => void make()} disabled={busy}>
          <CalendarPlus className="size-5" aria-hidden /> Add to my calendar
        </Button>
        {inApp && (
          <a href={safariLink} target="_blank" rel="noopener" className="inline-flex items-center gap-2 h-11 px-4 rounded-full bg-sage-soft text-sage-strong text-[15px] font-medium">
            Open in Safari instead
          </a>
        )}
      </div>
      <details className="mt-4 text-[14px] text-ink-2">
        <summary className="cursor-pointer font-medium text-ink">How to add it on iPhone</summary>
        <ol className="list-decimal pl-5 mt-2 space-y-1">
          <li>In the Calendar app, make a calendar named Grounded (Calendars, then Add Calendar).</li>
          <li>Tap Add to my calendar. If nothing opens, tap Open in Safari instead, then Add to my calendar there.</li>
          <li>Tap the downloaded file, then Add All, and choose the Grounded calendar.</li>
          <li>For the widget, add Calendar's Up Next widget to your Home or Lock Screen.</li>
          <li>To change times later, delete the Grounded calendar and add a new file.</li>
        </ol>
      </details>
    </Card>
  );
}
