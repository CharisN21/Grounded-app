import { useEffect, useRef, useState } from 'react';
import { CloudOff, Database, FileJson, FlaskConical, HardDrive, Lock, Moon, Upload } from 'lucide-react';
import { Button, Card, CardTitle, ConfirmButton, Field, Input, PageHeader, Segmented, TextField, toast } from '../components/ui';
import { SafetyNotice } from '../features/common';
import { useProfile } from '../lib/hooks';
import { deleteAllData, MODE_KEY, mode, updateProfile } from '../lib/db';
import { deviceTimeZone, isValidLocalDate, toLocalDate } from '../lib/date';
import { download, exportBundle, importBundle, validateBundle, type ImportResult } from '../lib/export';
import { seedDemo } from '../lib/demo';
import type { DataBundle, UserProfile } from '../lib/types';
import { LockCard, PhoneRemindersCard } from '../features/PhoneSettings';

export default function SettingsPage() {
  const profile = useProfile();
  return (
    <div className="max-w-2xl">
      <PageHeader title="Settings & privacy" />
      <div className="space-y-5">
        <ProfileCard profile={profile} />
        <ExperimentCard profile={profile} />
        <AppearanceCard profile={profile} />
        <LockCard />
        <RemindersCard profile={profile} />
        <PhoneRemindersCard profile={profile} />
        <SupportCard profile={profile} />
        <DataCard />
        <PrivacyCard />
        <DemoCard />
      </div>
    </div>
  );
}

function useField<T>(value: T, save: (v: T) => void) {
  const [v, setV] = useState(value);
  const first = useRef(true);
  useEffect(() => setV(value), [JSON.stringify(value)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (JSON.stringify(v) === JSON.stringify(value)) return;
    const t = setTimeout(() => save(v), 500);
    return () => clearTimeout(t);
  }, [JSON.stringify(v)]); // eslint-disable-line react-hooks/exhaustive-deps
  return [v, setV] as const;
}

function ProfileCard({ profile }: { profile: UserProfile }) {
  const [name, setName] = useField(profile.name, (v) => updateProfile({ name: v }));
  return (
    <Card>
      <CardTitle>You</CardTitle>
      <div className="space-y-4">
        <TextField label="Name used in greetings" value={name} onChange={setName} />
        <p className="text-[14px] text-ink-2">
          Time zone: <strong className="font-medium">{deviceTimeZone()}</strong>, taken from this device. Each entry keeps the calendar date it was made on, so travelling or changing time zones won't move past entries to another day.
        </p>
      </div>
    </Card>
  );
}

function ExperimentCard({ profile }: { profile: UserProfile }) {
  const [start, setStart] = useState(profile.experimentStartDate);
  const [end, setEnd] = useState(profile.experimentEndDate);
  useEffect(() => {
    setStart(profile.experimentStartDate);
    setEnd(profile.experimentEndDate);
  }, [profile.experimentStartDate, profile.experimentEndDate]);
  const valid = isValidLocalDate(start) && isValidLocalDate(end) && end >= start;
  const save = async () => {
    if (!valid) return;
    await updateProfile({ experimentStartDate: start, experimentEndDate: end });
    toast('Experiment dates updated');
  };
  return (
    <Card>
      <CardTitle>Experiment dates</CardTitle>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Start" htmlFor="exp-start">
          <Input id="exp-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="End" htmlFor="exp-end">
          <Input id="exp-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
        </Field>
      </div>
      {!valid && <p className="text-[13.5px] text-ink-2 mt-2">The end date needs to be on or after the start date.</p>}
      <p className="text-[13.5px] text-ink-3 mt-3">Changing dates never deletes entries. Entries outside the range stay in your journal and in "All time" insights.</p>
      <div className="mt-4 flex gap-2">
        <Button onClick={save} disabled={!valid || (start === profile.experimentStartDate && end === profile.experimentEndDate)}>
          Save dates
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            setStart('2026-12-18');
            setEnd('2026-12-31');
          }}
        >
          Reset to Dec 18–31
        </Button>
      </div>
    </Card>
  );
}

function AppearanceCard({ profile }: { profile: UserProfile }) {
  return (
    <Card>
      <CardTitle>
        <span className="inline-flex items-center gap-2">
          <Moon className="size-5 text-ink-3" aria-hidden /> Appearance
        </span>
      </CardTitle>
      <Segmented
        label="Theme"
        value={profile.theme}
        onChange={(v) => updateProfile({ theme: v })}
        options={[
          { value: 'system', label: 'Match device' },
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ]}
      />
    </Card>
  );
}

function RemindersCard({ profile }: { profile: UserProfile }) {
  return (
    <Card>
      <CardTitle>Gentle reminder</CardTitle>
      <p className="text-[14.5px] text-ink-2 mb-4">
        An optional note on the Today screen after your chosen time, only if you haven't checked in. No notification permission is needed, and nothing is sent to your phone when the app is closed.
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-3 text-[15px]">
          <input type="checkbox" checked={profile.remindersEnabled} onChange={(e) => updateProfile({ remindersEnabled: e.target.checked })} className="size-5 accent-[var(--sage-strong)]" />
          Show an in-app reminder
        </label>
        <label className="flex items-center gap-2 text-[15px]">
          <span className="text-ink-2">after</span>
          <input type="time" value={profile.checkInTime} onChange={(e) => updateProfile({ checkInTime: e.target.value })} className="h-11 rounded-xl bg-surface-2/70 px-3 text-ink" aria-label="Preferred check-in time" />
        </label>
      </div>
    </Card>
  );
}

function SupportCard({ profile }: { profile: UserProfile }) {
  const [s, setS] = useField(profile.support, (v) => updateProfile({ support: v }));
  return (
    <Card>
      <CardTitle>Support plan</CardTitle>
      <p className="text-[14.5px] text-ink-2 mb-4">Optional. These appear in PAUSE and reflections so help is one tap away. They stay on this device.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Someone I trust" optional value={s.trustedName} onChange={(v) => setS({ ...s, trustedName: v })} placeholder="Name" />
        <TextField label="Their phone or contact" optional value={s.trustedContact} onChange={(v) => setS({ ...s, trustedContact: v })} placeholder="+254…" />
        <TextField label="Professional support" optional value={s.professionalName} onChange={(v) => setS({ ...s, professionalName: v })} placeholder="Counsellor, campus wellness centre, doctor" />
        <TextField label="Their contact" optional value={s.professionalContact} onChange={(v) => setS({ ...s, professionalContact: v })} />
      </div>
      <div className="mt-4">
        <TextField multiline rows={2} label="Notes to myself for hard moments" optional value={s.notes} onChange={(v) => setS({ ...s, notes: v })} />
      </div>
      <div className="mt-5">
        <SafetyNotice />
      </div>
    </Card>
  );
}

function DataCard() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<DataBundle | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState('');

  const onFile = async (f: File) => {
    setError('');
    setResult(null);
    try {
      const bundle = validateBundle(JSON.parse(await f.text()));
      setPending(bundle);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read that file.');
    }
  };
  const doImport = async (strategy: 'merge' | 'replace') => {
    if (!pending) return;
    try {
      setResult(await importBundle(pending, strategy));
      setPending(null);
      toast('Backup restored');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed.');
    }
  };
  const count = (b: DataBundle) => b.checkIns.length + b.emotionalEntries.length + b.pauseSessions.length + b.learningSessions.length + b.eveningReflections.length + b.knowledgeItems.length + b.studyQuizzes.length + b.studyNotes.length + b.studySources.length + b.deepDives.length;

  return (
    <Card>
      <CardTitle>
        <span className="inline-flex items-center gap-2">
          <Database className="size-5 text-ink-3" aria-hidden /> Backup & restore
        </span>
      </CardTitle>
      <p className="text-[14.5px] text-ink-2 mb-4">
        Download a backup regularly, especially before clearing your browser or switching phones. Restoring adds the backup's entries to this device.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={async () => download(`grounded-backup-${toLocalDate()}.json`, JSON.stringify(await exportBundle(), null, 2), 'application/json')} data-testid="settings-export">
          <FileJson className="size-4" /> Download backup
        </Button>
        <Button variant="secondary" onClick={() => fileRef.current?.click()}>
          <Upload className="size-4" /> Restore from file
        </Button>
        <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" aria-label="Choose backup file" data-testid="import-input" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
      </div>
      {error && (
        <p className="mt-3 text-[14px] text-ink" role="alert">
          {error}
        </p>
      )}
      {pending && (
        <div className="mt-4 rounded-2xl bg-surface-2/70 p-4 space-y-3" data-testid="import-confirm">
          <p className="text-[14.5px]">
            Backup from {pending.exportedAt.slice(0, 10) || 'an unknown date'} with {count(pending)} records.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => doImport('merge')} data-testid="import-merge">
              Merge with this device
            </Button>
            <ConfirmButton onConfirm={() => doImport('replace')} confirmText="Replace everything? Tap again">
              Replace everything
            </ConfirmButton>
            <Button size="sm" variant="ghost" onClick={() => setPending(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {result && (
        <p className="mt-3 text-[14px] text-ink-2" role="status">
          Restored {result.added} records.
        </p>
      )}
      <div className="mt-6 pt-5 border-t border-line/70">
        <p className="text-[14.5px] font-medium mb-1">Delete all data</p>
        <p className="text-[13.5px] text-ink-3 mb-3">Permanently removes every entry and setting from this device{mode === 'demo' ? ' (demo database only)' : ''}. Download a backup first if you might want it later.</p>
        <ConfirmButton
          onConfirm={async () => {
            await deleteAllData();
            toast('All data deleted from this device');
          }}
          confirmText="This cannot be undone. Tap again"
        >
          Delete everything
        </ConfirmButton>
      </div>
    </Card>
  );
}

function PrivacyCard() {
  const [estimate, setEstimate] = useState<string>('');
  const [persisted, setPersisted] = useState<boolean | null>(null);
  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => e.usage !== undefined && setEstimate(`${((e.usage ?? 0) / 1024 / 1024).toFixed(1)} MB used`));
    navigator.storage?.persisted?.().then(setPersisted);
  }, []);
  return (
    <Card>
      <CardTitle>
        <span className="inline-flex items-center gap-2">
          <Lock className="size-5 text-ink-3" aria-hidden /> Privacy
        </span>
      </CardTitle>
      <div className="space-y-3 text-[14.5px] leading-relaxed text-ink-2">
        <p className="flex gap-2.5">
          <HardDrive className="size-4 shrink-0 mt-1 text-ink-3" aria-hidden />
          <span>
            Everything you write is stored only in this browser on this device (IndexedDB). There are no accounts, no servers, no analytics, no advertising trackers, and nothing is sent to AI services.
          </span>
        </p>
        <p className="flex gap-2.5">
          <CloudOff className="size-4 shrink-0 mt-1 text-ink-3" aria-hidden />
          <span>
            Your laptop and phone do not sync. Each device keeps its own entries. To move entries, download a backup on one device and restore it on the other. Optional encrypted cloud sync may come later and will always be off unless you set it up.
          </span>
        </p>
        <p>
          <strong className="font-medium text-ink">Important:</strong> clearing your browser's site data, using private browsing, or uninstalling the browser can permanently delete your entries. On iPhone, add Grounded to your Home Screen and open it from there. Keep regular backups.
        </p>
        <p>Anyone who can unlock this device and open this browser can read your entries. A PIN inside a web app would not truly protect browser data, so Grounded relies on your device's own lock screen instead.</p>
        <p className="text-[13px] text-ink-3">
          {estimate && `${estimate} · `}
          {persisted === null ? '' : persisted ? 'The browser has agreed to keep this data under storage pressure.' : 'The browser may clear this data under storage pressure; backups are recommended.'}
        </p>
      </div>
    </Card>
  );
}

function DemoCard() {
  const switchMode = (m: 'real' | 'demo') => {
    localStorage.setItem(MODE_KEY, m);
    window.location.hash = '/today';
    window.location.reload();
  };
  return (
    <Card>
      <CardTitle>
        <span className="inline-flex items-center gap-2">
          <FlaskConical className="size-5 text-ink-3" aria-hidden /> Demo mode
        </span>
      </CardTitle>
      {mode === 'demo' ? (
        <>
          <p className="text-[14.5px] text-ink-2 mb-4">You're viewing sample data in a separate database. Your real entries are untouched.</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={async () => {
                await seedDemo();
                toast('Sample data refreshed');
              }}
            >
              Refresh sample data
            </Button>
            <Button onClick={() => switchMode('real')}>Return to my real journal</Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-[14.5px] text-ink-2 mb-4">Explore Grounded with realistic sample entries. Demo data lives in a completely separate database and never mixes with your journal.</p>
          <Button
            variant="secondary"
            onClick={() => {
              localStorage.setItem('grounded:seed-demo', '1');
              switchMode('demo');
            }}
          >
            Open demo mode
          </Button>
        </>
      )}
    </Card>
  );
}
