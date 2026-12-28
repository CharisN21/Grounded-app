import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, Check, Circle, Feather, Hand, HeartPulse, Moon, NotebookPen, Settings, Timer } from 'lucide-react';
import { Button, Card, CardTitle, Chips, cn, TextField } from '../components/ui';
import { JourneyHeatmap, ProgressRing } from '../components/progress';
import { useDataset } from '../lib/useDataset';
import { filterDataset, journeyCells } from '../lib/insights';
import { ENCOURAGEMENTS, INTENTIONS, MOODS, SPIRITUAL } from '../lib/constants';
import { db, patchRecord, saveRecord } from '../lib/db';
import { emptyCheckIn } from '../lib/factories';
import { deviceTimeZone, experimentStatus, formatLongDate, formatTime, greeting, toLocalDate } from '../lib/date';
import { navigate, useDrafts, useNow, useProfile } from '../lib/hooks';
import { useFlows } from '../App';
import { EnergySlider } from '../features/common';
import { DETAILED_DRAFT } from '../features/DetailedEntry';
import { StudyNextCard } from '../features/WeeklyStudy';
import { ACTIVE_SESSION_KEY } from '../features/LearningSession';
import type { DailyCheckIn } from '../lib/types';

export default function TodayPage() {
  const now = useNow(15000);
  const profile = useProfile();
  const today = toLocalDate(now);
  const st = experimentStatus(profile.experimentStartDate, profile.experimentEndDate, today);
  const { open } = useFlows();
  const drafts = useDrafts();

  const checkIns = useLiveQuery(() => db.checkIns.where('localDate').equals(today).sortBy('createdAt'), [today]);
  const emotional = useLiveQuery(() => db.emotionalEntries.where('localDate').equals(today).toArray(), [today]);
  const pauses = useLiveQuery(() => db.pauseSessions.where('localDate').equals(today).count(), [today]);
  const learning = useLiveQuery(() => db.learningSessions.where('localDate').equals(today).toArray(), [today]);
  const evenings = useLiveQuery(() => db.eveningReflections.where('localDate').equals(today).count(), [today]);

  const checkIn = checkIns?.[checkIns.length - 1];

  // One encouragement per day, rotating quietly through the list.
  const encouragement = useMemo(() => {
    const n = Number(today.replace(/-/g, '')) % ENCOURAGEMENTS.length;
    return ENCOURAGEMENTS[n];
  }, [today]);

  const reminderDue =
    profile.remindersEnabled && profile.checkInTime && !checkIn?.mood && `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}` >= profile.checkInTime;

  const emotionalCount = (emotional?.filter((e) => !e.draft).length ?? 0) + (pauses ?? 0);
  const noted = [checkIn?.mood || checkIn?.energy, checkIn?.spiritualityStatus, learning?.length, emotionalCount, evenings].filter(Boolean).length;
  const raw = useDataset();
  const journey = useMemo(() => (raw ? journeyCells(filterDataset(raw, profile.experimentStartDate, profile.experimentEndDate), profile.experimentStartDate, profile.experimentEndDate) : []), [raw, profile.experimentStartDate, profile.experimentEndDate]);

  return (
    <div className="space-y-5">
      {/* A. Greeting: hero with the brand artwork */}
      <header className="relative overflow-hidden rounded-[30px] bg-sky shadow-soft min-h-[230px] sm:min-h-[270px] anim-fade-up">
        <img
          src="./brand-art.jpg"
          alt=""
          className="absolute right-0 top-0 h-full w-[62%] sm:w-[52%] object-cover object-[50%_62%] [mask-image:linear-gradient(to_right,transparent,black_38%)] transition-transform duration-[1.6s] ease-out hover:scale-[1.03]"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-sky via-sky/85 to-transparent sm:via-sky/70" aria-hidden />
        <div className="relative p-5 sm:p-8 max-w-[70%] sm:max-w-[58%]">
          <div className="flex items-start justify-between gap-3">
            <p className="text-[12px] uppercase tracking-[0.14em] text-[#1f4a2c]/80 font-medium mb-3">Grounded · your private space</p>
          </div>
          <h1 className="font-serif text-[34px] sm:text-[48px] leading-[1.02] tracking-[-0.015em] text-[#0f2416]" data-testid="greeting">
            {greeting(profile.name, now)}
          </h1>
          <p className="mt-3 text-[16px] sm:text-[18px] text-[#2a4433]" data-testid="today-date">
            {formatLongDate(now)}.
          </p>
          <p className="mt-0.5 text-[14px] text-[#2a4433]/80" data-testid="day-number">
            {st.phase === 'during' && `Day ${st.dayNumber} of ${st.totalDays}`}
            {st.phase === 'before' && `Your ${st.totalDays}-day experiment begins in ${st.daysUntilStart} day${st.daysUntilStart === 1 ? '' : 's'}`}
            {st.phase === 'after' && `Your ${st.totalDays}-day experiment is complete`}
            <span aria-hidden> · </span>
            <time dateTime={now.toISOString()} data-testid="clock">
              {formatTime(now)}
            </time>{' '}
            <span className="whitespace-nowrap">{deviceTimeZone().replace(/_/g, ' ')}</span>
          </p>
        </div>
        <a href="#/settings" className="lg:hidden absolute top-3 right-3 size-11 grid place-items-center rounded-full bg-[#0b1f0e]/45 text-white backdrop-blur-md" aria-label="Settings and privacy">
          <Settings className="size-5" />
        </a>
      </header>

      {st.phase === 'after' && (
        <Card className="bg-sage-softer border-sage/20">
          <p className="font-serif text-[20px] mb-1">Your experiment has ended.</p>
          <p className="text-ink-2 text-[15px] mb-4">Everything you recorded is preserved. You can keep logging, and when you're ready, walk through your review.</p>
          <Button onClick={() => navigate('/review')}>
            <NotebookPen className="size-4" /> Open the 14-day review
          </Button>
        </Card>
      )}

      {reminderDue && (
        <div className="rounded-2xl bg-sage-softer px-4 py-3 text-[15px] text-ink-2" role="status">
          A gentle nudge: it's past your chosen check-in time. Only if you'd like to.
        </div>
      )}

      <Unfinished drafts={drafts} onDetailed={() => open({ kind: 'detailed' })} />

      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr] items-start">
        <div className="space-y-5 min-w-0 stagger">
          <CheckInCard today={today} checkIn={checkIn} />
          <SpiritualCard today={today} checkIn={checkIn} />
        </div>
        <div className="space-y-5 min-w-0 stagger">
          {/* D. Quick actions */}
          <section aria-labelledby="qa-title">
            <h2 id="qa-title" className="sr-only">
              Quick actions
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <QuickAction icon={<HeartPulse />} label="Quick check-in" sub="10 seconds" onClick={() => open({ kind: 'quick' })} />
              <QuickAction icon={<Feather />} label="Detailed reflection" sub="Step by step" onClick={() => open({ kind: 'detailed' })} />
              <QuickAction icon={<BookOpen />} label="Start learning" sub="From 5 minutes" onClick={() => navigate('/learn?start=1')} />
              <button
                onClick={() => open({ kind: 'pause' })}
                className="lift group relative overflow-hidden rounded-[24px] bg-forest text-[#e9f2dc] p-4 text-left min-h-[112px] flex flex-col justify-between shadow-soft"
                data-testid="pause-button"
              >
                <span className="absolute -bottom-8 -right-8 size-24 rounded-full bg-clay/40 blur-xl transition-transform duration-700 group-hover:scale-125" aria-hidden />
                <Hand className="relative size-6 text-clay" aria-hidden />
                <span className="relative">
                  <span className="block font-semibold text-[16px] tracking-wide">PAUSE</span>
                  <span className="block text-[13px] opacity-75">I feel overwhelmed</span>
                </span>
              </button>
            </div>
          </section>

          <StudyNextCard />

          {/* E. Daily overview with a progress ring (counts what's noted, never what's missing) */}
          <Card>
            <div className="flex items-center gap-4 mb-2">
              <ProgressRing value={noted} max={5} size={84} stroke={8} label={`${noted} of 5 daily anchors noted`}>
                <span className="font-serif text-[22px] tabular-nums">
                  {noted}
                  <span className="text-[13px] text-ink-3">/5</span>
                </span>
              </ProgressRing>
              <div>
                <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-ink-3">Today so far</p>
                <h2 className="font-serif text-[22px] leading-snug">{noted === 0 ? 'A fresh page' : noted >= 5 ? 'Everything noted' : `${noted} noted so far`}</h2>
              </div>
            </div>
            <ul className="divide-y divide-line/70" data-testid="overview">
              <OverviewRow label="Morning check-in" value={checkIn?.mood || checkIn?.energy ? 'Logged' : null} />
              <OverviewRow label="Spiritual anchor" value={checkIn?.spiritualityStatus ? 'Noted' : null} />
              <OverviewRow
                label="Learning sessions"
                value={learning?.length ? `${learning.length} · ${learning.reduce((a, s) => a + (s.duration || 0), 0)} min` : null}
              />
              <OverviewRow label="Emotional logs" value={emotionalCount ? String(emotionalCount) : null} />
              <OverviewRow
                label="Evening reflection"
                value={evenings ? 'Done' : null}
                action={
                  !evenings ? (
                    <button onClick={() => open({ kind: 'evening' })} className="text-[14px] text-sage-strong font-medium inline-flex items-center gap-1">
                      <Moon className="size-3.5" aria-hidden /> Reflect
                    </button>
                  ) : undefined
                }
              />
            </ul>
          </Card>

          {journey.length > 0 && journey.length <= 31 && (
            <Card>
              <div className="flex items-baseline justify-between mb-3">
                <h2 className="font-serif text-[20px]">Your 14 days</h2>
                <a href="#/insights" className="text-[13px] text-sage-strong font-medium hover:underline underline-offset-2">
                  Insights
                </a>
              </div>
              <JourneyHeatmap cells={journey} compact onSelect={(d) => navigate(`/reflect?date=${d}`)} />
            </Card>
          )}

          {/* F. Encouragement */}
          <figure className="relative rounded-[26px] bg-forest text-[#e9f2dc] p-5 overflow-hidden">
            <span className="absolute -top-6 -right-6 size-24 rounded-full bg-clay/30 blur-2xl" aria-hidden />
            <blockquote className="relative font-serif italic text-[19px] leading-snug">“{encouragement}”</blockquote>
          </figure>
        </div>
      </div>
    </div>
  );
}

function QuickAction({ icon, label, sub, onClick }: { icon: React.ReactNode; label: string; sub: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="lift group rounded-[24px] bg-surface border border-line/60 shadow-soft p-4 text-left min-h-[112px] flex flex-col justify-between hover:border-sage/40">
      <span className="size-10 rounded-2xl bg-sage-softer grid place-items-center text-sage-strong [&>svg]:size-5 transition-transform duration-500 group-hover:scale-110 group-hover:-rotate-6" aria-hidden>
        {icon}
      </span>
      <span>
        <span className="block font-medium text-[15.5px] leading-tight">{label}</span>
        <span className="block text-[13px] text-ink-3">{sub}</span>
      </span>
    </button>
  );
}

function OverviewRow({ label, value, action }: { label: string; value: string | null; action?: React.ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-3 py-3">
      <span className="flex items-center gap-2.5 text-[15px]">
        {value ? <Check className="size-4 text-sage-strong" aria-hidden strokeWidth={2.5} /> : <Circle className="size-4 text-line" aria-hidden />}
        {label}
      </span>
      <span className="text-[14px] text-ink-3 tabular-nums">{value ?? action ?? 'Not logged'}</span>
    </li>
  );
}

/** Saves on every change: the first interaction creates today's record, later ones update it. */
function useCheckInSaver(today: string, _checkIn: DailyCheckIn | undefined) {
  // Look up the record inside a transaction so two quick taps never create two records.
  return async (patch: Partial<DailyCheckIn>) => {
    await db.transaction('rw', db.checkIns, async () => {
      const list = await db.checkIns.where('localDate').equals(today).sortBy('createdAt');
      const cur = list[list.length - 1];
      if (cur) await patchRecord(db.checkIns, cur.id, patch);
      else await saveRecord(db.checkIns, { ...emptyCheckIn(today), ...patch });
    });
  };
}

function useDebouncedText(initial: string, save: (v: string) => void, key: string) {
  const [v, setV] = useState(initial);
  useEffect(() => setV(initial), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (v === initial) return;
    const t = setTimeout(() => save(v), 500);
    return () => clearTimeout(t);
  }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
  return [v, setV] as const;
}

function SavedHint({ show }: { show: boolean }) {
  return (
    <p className={cn('text-[13px] text-ink-3 transition-opacity', show ? 'opacity-100' : 'opacity-0')} aria-live="polite">
      {show ? 'Saved' : ''}
    </p>
  );
}

function CheckInCard({ today, checkIn }: { today: string; checkIn?: DailyCheckIn }) {
  const save = useCheckInSaver(today, checkIn);
  const [notes, setNotes] = useDebouncedText(checkIn?.intentionNotes ?? '', (v) => save({ intentionNotes: v }), (checkIn?.id ?? 'new') + today);
  return (
    <Card aria-labelledby="checkin-title" data-testid="checkin-card">
      <CardTitle kicker="Morning check-in" id="checkin-title">
        How are you arriving today?
      </CardTitle>
      <div className="space-y-6">
        <Chips options={MOODS} value={checkIn?.mood ?? null} onChange={(v) => save({ mood: v })} size="sm" label={<span className="sr-only">Mood</span>} />
        <EnergySlider value={checkIn?.energy ?? null} onChange={(v) => save({ energy: v })} />
        <Chips label="An intention for today" optional options={INTENTIONS} value={checkIn?.intention ?? null} onChange={(v) => save({ intention: v })} size="sm" />
        <TextField label="Anything on your mind?" optional value={notes} onChange={setNotes} placeholder="A sentence is plenty" />
        <SavedHint show={!!checkIn} />
      </div>
    </Card>
  );
}

function SpiritualCard({ today, checkIn }: { today: string; checkIn?: DailyCheckIn }) {
  const save = useCheckInSaver(today, checkIn);
  const [notes, setNotes] = useDebouncedText(checkIn?.spiritualityNotes ?? '', (v) => save({ spiritualityNotes: v }), (checkIn?.id ?? 'new') + today);
  return (
    <Card aria-labelledby="spirit-title" data-testid="spiritual-card">
      <CardTitle kicker="Daily anchor" id="spirit-title">
        Have you made space for God today?
      </CardTitle>
      <div className="space-y-5">
        <Chips options={SPIRITUAL} value={checkIn?.spiritualityStatus ?? null} onChange={(v) => save({ spiritualityStatus: v })} columns label={<span className="sr-only">Spiritual anchor</span>} />
        {checkIn?.spiritualityStatus && checkIn.spiritualityStatus !== 'private' && (
          <TextField multiline rows={2} label="A reflection" optional value={notes} onChange={setNotes} placeholder="A verse, a prayer, a thought…" />
        )}
        <p className="text-[13px] text-ink-3">This is part of a relationship, not a score. Nothing here is counted against you.</p>
      </div>
    </Card>
  );
}

function Unfinished({ drafts, onDetailed }: { drafts: string[]; onDetailed: () => void }) {
  const hasDetailed = drafts.includes(DETAILED_DRAFT);
  const hasLearning = drafts.includes(ACTIVE_SESSION_KEY);
  if (!hasDetailed && !hasLearning) return null;
  return (
    <div className="flex flex-wrap gap-2" aria-label="Unfinished">
      {hasLearning && (
        <Button variant="quiet" size="sm" onClick={() => navigate('/learn')}>
          <Timer className="size-4" /> Return to your learning session
        </Button>
      )}
      {hasDetailed && (
        <Button variant="quiet" size="sm" onClick={onDetailed}>
          <Feather className="size-4" /> Continue your reflection
        </Button>
      )}
    </div>
  );
}
