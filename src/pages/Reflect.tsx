import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Feather, Hand, HeartPulse, Moon, Pencil, Plus, Sunrise, Trash2, Undo2 } from 'lucide-react';
import { Button, Card, ConfirmButton, EmptyState, Pill, PageHeader, Segmented, toast } from '../components/ui';
import { ALTERNATIVES, GROUNDING, INTENTIONS, labelOf, labelsOf, MOODS, RECOVERY_RESULTS, RECOVERY_TIMES, SPIRITUAL, TRIGGERS, URGES } from '../lib/constants';
import { db } from '../lib/db';
import { formatDayLabel, timeFromTimestamp, toLocalDate } from '../lib/date';
import { useFlows } from '../App';
import { SafetyNotice } from '../features/common';
import { CheckInSheet, PauseEditSheet } from '../features/EditSheets';
import type { DailyCheckIn, EmotionalEntry, EveningReflection, PauseSession } from '../lib/types';

type Item =
  | { kind: 'checkin'; ts: string; date: string; rec: DailyCheckIn }
  | { kind: 'emotional'; ts: string; date: string; rec: EmotionalEntry }
  | { kind: 'pause'; ts: string; date: string; rec: PauseSession }
  | { kind: 'evening'; ts: string; date: string; rec: EveningReflection };

type Filter = 'all' | 'checkins' | 'emotional' | 'pause' | 'evening';

export default function ReflectPage({ params }: { params: URLSearchParams }) {
  const { open } = useFlows();
  const [filter, setFilter] = useState<Filter>('all');
  const [days, setDays] = useState(10);
  const [onDate, setOnDate] = useState(params.get('date') ?? '');
  useEffect(() => setOnDate(params.get('date') ?? ''), [params]);
  const [editCheckIn, setEditCheckIn] = useState<{ rec?: DailyCheckIn } | null>(null);
  const [editPause, setEditPause] = useState<PauseSession | null>(null);

  const data = useLiveQuery(async () => {
    const [c, e, p, ev] = await Promise.all([db.checkIns.toArray(), db.emotionalEntries.toArray(), db.pauseSessions.toArray(), db.eveningReflections.toArray()]);
    return { c, e: e.filter((x) => !x.draft), p, ev };
  }, []);

  const groups = useMemo(() => {
    if (!data) return [];
    let items: Item[] = [
      ...data.c.map((rec) => ({ kind: 'checkin' as const, ts: rec.timestamp, date: rec.localDate, rec })),
      ...data.e.map((rec) => ({ kind: 'emotional' as const, ts: rec.timestamp, date: rec.localDate, rec })),
      ...data.p.map((rec) => ({ kind: 'pause' as const, ts: rec.timestamp, date: rec.localDate, rec })),
      ...data.ev.map((rec) => ({ kind: 'evening' as const, ts: rec.timestamp, date: rec.localDate, rec })),
    ];
    if (filter === 'checkins') items = items.filter((i) => i.kind === 'checkin');
    if (filter === 'emotional') items = items.filter((i) => i.kind === 'emotional');
    if (filter === 'pause') items = items.filter((i) => i.kind === 'pause');
    if (filter === 'evening') items = items.filter((i) => i.kind === 'evening');
    if (onDate) items = items.filter((i) => i.date === onDate);
    const map = new Map<string, Item[]>();
    items.forEach((i) => map.set(i.date, [...(map.get(i.date) ?? []), i]));
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([date, xs]) => ({ date, items: xs.sort((a, b) => b.ts.localeCompare(a.ts)) }));
  }, [data, filter, onDate]);

  const remove = async (i: Item) => {
    const table = i.kind === 'checkin' ? db.checkIns : i.kind === 'emotional' ? db.emotionalEntries : i.kind === 'pause' ? db.pauseSessions : db.eveningReflections;
    await table.delete(i.rec.id);
    toast('Entry deleted');
  };
  const edit = (i: Item) => {
    if (i.kind === 'checkin') setEditCheckIn({ rec: i.rec });
    if (i.kind === 'pause') setEditPause(i.rec);
    if (i.kind === 'evening') open({ kind: 'evening', edit: i.rec });
    if (i.kind === 'emotional') open({ kind: i.rec.entryType, edit: i.rec } as never);
  };

  return (
    <div>
      <PageHeader title="Reflect" subtitle="Notice what's happening, without judging it." />

      <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 mb-6 stagger">
        <ActionTile icon={<HeartPulse />} label="Quick check-in" onClick={() => open({ kind: 'quick' })} />
        <ActionTile icon={<Feather />} label="Detailed reflection" onClick={() => open({ kind: 'detailed' })} />
        <ActionTile icon={<Hand />} label="PAUSE" onClick={() => open({ kind: 'pause' })} strong />
        <ActionTile icon={<Undo2 />} label="Return after a setback" onClick={() => open({ kind: 'recovery' })} />
        <ActionTile icon={<Moon />} label="Evening reflection" onClick={() => open({ kind: 'evening' })} />
        <ActionTile icon={<Sunrise />} label="Add a past check-in" onClick={() => setEditCheckIn({})} />
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <Segmented<Filter>
          label="Filter entries"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'checkins', label: 'Check-ins' },
            { value: 'emotional', label: 'Emotions' },
            { value: 'pause', label: 'PAUSE' },
            { value: 'evening', label: 'Evening' },
          ]}
        />
        <label className="flex items-center gap-2 text-[14px] text-ink-2">
          <span>On date</span>
          <input type="date" value={onDate} max={toLocalDate()} onChange={(e) => setOnDate(e.target.value)} className="h-10 rounded-xl bg-surface-2/70 px-3 text-[15px] text-ink" />
        </label>
        {onDate && (
          <Button variant="ghost" size="sm" onClick={() => setOnDate('')}>
            Show all days
          </Button>
        )}
      </div>

      {data && groups.length === 0 && (
        <Card>
          <EmptyState icon={<Feather className="size-5" />} title="Nothing here yet">
            When you log a check-in, PAUSE or reflection, it will appear here. Missing days are simply unrecorded.
          </EmptyState>
        </Card>
      )}

      <div className="space-y-6">
        {groups.slice(0, days).map((g) => (
          <section key={g.date} aria-labelledby={`d-${g.date}`}>
            <h2 id={`d-${g.date}`} className="font-serif text-[20px] mb-2.5 px-1 flex items-center justify-between">
              {formatDayLabel(g.date)}
              <button className="text-[13px] font-sans text-sage-strong font-medium inline-flex items-center gap-1" onClick={() => open({ kind: 'quick', date: g.date })}>
                <Plus className="size-3.5" aria-hidden /> Add
              </button>
            </h2>
            <div className="space-y-3">
              {g.items.map((i) => (
                <EntryCard key={i.rec.id} item={i} onEdit={() => edit(i)} onDelete={() => remove(i)} />
              ))}
            </div>
          </section>
        ))}
        {groups.length > days && (
          <div className="text-center">
            <Button variant="secondary" onClick={() => setDays(days + 10)}>
              Show earlier days
            </Button>
          </div>
        )}
      </div>

      <div className="mt-10">
        <SafetyNotice />
      </div>

      <CheckInSheet open={!!editCheckIn} onClose={() => setEditCheckIn(null)} edit={editCheckIn?.rec} />
      <PauseEditSheet open={!!editPause} onClose={() => setEditPause(null)} edit={editPause ?? undefined} />
    </div>
  );
}

function ActionTile({ icon, label, onClick, strong }: { icon: React.ReactNode; label: string; onClick: () => void; strong?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={
        strong
          ? 'lift rounded-[22px] bg-forest text-[#e9f2dc] p-3.5 text-left min-h-[88px] flex flex-col justify-between'
          : 'lift rounded-[22px] bg-surface border border-line/60 shadow-soft p-3.5 text-left min-h-[88px] flex flex-col justify-between hover:border-sage/40'
      }
    >
      <span className={strong ? 'text-clay [&>svg]:size-5' : 'text-sage-strong [&>svg]:size-5'} aria-hidden>
        {icon}
      </span>
      <span className="text-[14px] font-medium leading-tight">{label}</span>
    </button>
  );
}

function Row({ k, v }: { k: string; v?: string | number | null }) {
  if (v === null || v === undefined || v === '') return null;
  return (
    <div className="text-[14.5px] leading-relaxed">
      <span className="text-ink-3">{k}: </span>
      <span className="text-ink whitespace-pre-line">{v}</span>
    </div>
  );
}

function EntryCard({ item, onEdit, onDelete }: { item: Item; onEdit: () => void; onDelete: () => void }) {
  const time = timeFromTimestamp(item.ts);
  let title = '';
  let body: React.ReactNode = null;
  if (item.kind === 'checkin') {
    const r = item.rec;
    title = 'Daily check-in';
    body = (
      <>
        <Row k="Arrived" v={labelOf(MOODS, r.mood)} />
        <Row k="Energy" v={r.energy ? `${r.energy}/5` : null} />
        <Row k="Intention" v={labelOf(INTENTIONS, r.intention)} />
        <Row k="Notes" v={r.intentionNotes} />
        <Row k="Space for God" v={labelOf(SPIRITUAL, r.spiritualityStatus)} />
        {r.spiritualityStatus !== 'private' && <Row k="Reflection" v={r.spiritualityNotes} />}
      </>
    );
  } else if (item.kind === 'emotional') {
    const r = item.rec;
    title = r.entryType === 'quick' ? 'Quick check-in' : r.entryType === 'detailed' ? 'Reflection' : 'Return after a setback';
    body = (
      <>
        <Row k="Feeling" v={labelOf(MOODS, r.emotion)} />
        <Row k="Intensity" v={r.intensity ? `${r.intensity}/5` : null} />
        <Row k="Energy" v={r.energy ? `${r.energy}/5` : null} />
        <Row k="Triggers" v={labelsOf(TRIGGERS, r.triggerCategories)} />
        <Row k="Trigger note" v={r.triggerNote} />
        <Row k="What happened" v={r.whatHappened} />
        <Row k="Feelings" v={r.feelings} />
        <Row k="Thoughts" v={r.thoughts} />
        <Row k="Urges noticed" v={labelsOf(URGES, r.urgeCategories)} />
        <Row k="Response" v={r.response} />
        <Row k="What helped" v={labelsOf(ALTERNATIVES, r.responseActions)} />
        <Row k="Did it help" v={labelOf(RECOVERY_RESULTS, r.responseEffectiveness)} />
        <Row k="Recovery time" v={labelOf(RECOVERY_TIMES, r.recoveryDuration)} />
        <Row k="Healthier response" v={r.healthierResponse} />
        <Row k="What I need" v={r.need} />
        <Row k="Kind words" v={r.entryType === 'recovery' ? r.reflection : null} />
        <Row k="Reflection" v={r.entryType !== 'recovery' ? r.reflection : null} />
        <Row k="Protective change" v={r.protectiveChange} />
        <Row k="Repair" v={r.repairNeeded ? { no: 'No one else affected', maybe: 'Not sure', yes: 'Repair may help' }[r.repairNeeded] : null} />
        <Row k="Repair notes" v={r.recoveryNotes} />
        <Row k="Resuming with" v={r.resumeAction} />
        <Row k="Comment" v={r.comment} />
      </>
    );
  } else if (item.kind === 'pause') {
    const r = item.rec;
    title = 'PAUSE';
    body = (
      <>
        <Row k="Feeling" v={labelOf(MOODS, r.emotion)} />
        <Row k="Trigger" v={labelOf(TRIGGERS, r.trigger)} />
        <Row k="Intensity" v={r.intensityBefore ? `${r.intensityBefore}/5${r.intensityAfter ? ` → ${r.intensityAfter}/5` : ''}` : null} />
        <Row k="What happened" v={r.whatHappened} />
        <Row k="Trying to escape" v={r.escaping} />
        <Row k="Needed" v={r.need} />
        <Row k="Urge" v={labelOf(URGES, r.urge)} />
        <Row k="Grounding" v={labelOf(GROUNDING, r.selectedGroundingExercise)} />
        <Row k="Did instead" v={labelsOf(ALTERNATIVES, r.selectedAlternativeAction)} />
        <Row k="Helped" v={labelOf(RECOVERY_RESULTS, r.recoveryStatus)} />
        <Row k="Recovery time" v={labelOf(RECOVERY_TIMES, r.recoveryDuration)} />
        <Row k="Returned to" v={r.followUpAction} />
        <Row k="Notes" v={r.notes} />
        {r.completedStage < 5 && <Pill>Saved part-way</Pill>}
      </>
    );
  } else {
    const r = item.rec;
    title = 'Evening reflection';
    body = (
      <>
        <Row k="What stirred me" v={r.trigger} />
        <Row k="How I responded" v={r.response} />
        <Row k="Learned" v={r.lesson} />
        <Row k="Grateful for" v={r.gratitude} />
        <Row k="Tomorrow" v={r.tomorrowIntention} />
      </>
    );
  }
  return (
    <Card as="article" className="p-4 sm:p-5 anim-fade-up">
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="font-medium text-[15.5px]">{title}</h3>
          {time && <span className="text-[13px] text-ink-3 tabular-nums">{time}</span>}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button variant="ghost" size="sm" onClick={onEdit} aria-label={`Edit ${title}`}>
            <Pencil className="size-4" />
          </Button>
          <ConfirmButton onConfirm={onDelete} confirmText="Delete?" variant="ghost">
            <Trash2 className="size-4" aria-label={`Delete ${title}`} />
          </ConfirmButton>
        </div>
      </div>
      <div className="space-y-0.5">{body}</div>
    </Card>
  );
}
