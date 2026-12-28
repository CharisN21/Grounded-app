import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Bookmark, BookOpen, Link2, Lightbulb, Pencil, Plus, Search, Timer, Trash2 } from 'lucide-react';
import { Button, Card, Chips, ConfirmButton, DateField, EmptyState, Input, Pill, PageHeader, Scale, Segmented, Sheet, TextField, cn, toast } from '../components/ui';
import { ACADEMIC_SUBJECTS, INDEPENDENT_SUBJECTS } from '../lib/constants';
import { db, patchRecord, saveRecord } from '../lib/db';
import { emptyKnowledge, timestampFor } from '../lib/factories';
import { formatShortDate, timeFromTimestamp, toLocalDate } from '../lib/date';
import { navigate, useDrafts, useProfile } from '../lib/hooks';
import { useDataset } from '../lib/useDataset';
import { filterDataset, learningByDay, learningStats } from '../lib/insights';
import { CumulativeArea } from '../components/charts';
import { CountUp, ProgressRing } from '../components/progress';
import { ACTIVE_SESSION_KEY, LearningSessionFlow } from '../features/LearningSession';
import { EnergySlider } from '../features/common';
import { WeeklyStudy } from '../features/WeeklyStudy';
import type { KnowledgeItem, LearningSession } from '../lib/types';

type Tab = 'session' | 'week' | 'journal' | 'library';

export default function LearnPage({ params }: { params: URLSearchParams }) {
  const drafts = useDrafts();
  const hasActive = drafts.includes(ACTIVE_SESSION_KEY);
  const [tab, setTab] = useState<Tab>((params.get('tab') as Tab) || 'session');
  const [starting, setStarting] = useState(params.get('start') === '1' || hasActive);

  // Links into a section (a study topic, the browser's Back button) choose the tab.
  useEffect(() => {
    const t = params.get('tab') as Tab | null;
    if (t) setTab(t);
  }, [params]);

  useEffect(() => {
    if (params.get('start') === '1') {
      setTab('session');
      setStarting(true);
      navigate('/learn'); // clean the URL so refresh doesn't restart
    }
  }, [params]);

  return (
    <div>
      <PageHeader title="Learn" subtitle="Learn actively: ask, focus, then explain it back." />
      <div className="mb-5">
        <Segmented<Tab>
          label="Learning sections"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'session', label: hasActive ? 'Session · in progress' : 'Session' },
            { value: 'week', label: 'Weekly study' },
            { value: 'journal', label: 'Journal' },
            { value: 'library', label: 'Library' },
          ]}
        />
      </div>
      {tab === 'session' && (starting || hasActive ? <LearningSessionFlow onDone={() => setStarting(false)} /> : <SessionHome onStart={() => setStarting(true)} />)}
      {tab === 'week' && <WeeklyStudy params={params} />}
      {tab === 'journal' && <Journal />}
      {tab === 'library' && <Library />}
    </div>
  );
}

function LearningProgress() {
  const profile = useProfile();
  const raw = useDataset();
  if (!raw) return <div className="skeleton h-64 rounded-[26px]" />;
  const ds = filterDataset(raw, profile.experimentStartDate, profile.experimentEndDate);
  const byDay = learningByDay(ds, profile.experimentStartDate, profile.experimentEndDate);
  const ln = learningStats(ds);
  return (
    <Card>
      <div className="flex items-center gap-4 mb-4">
        <ProgressRing value={ln.completed} max={Math.max(1, ln.sessions)} size={76} stroke={8} label={`${ln.completed} of ${ln.sessions} sessions completed as planned`} tone="rose">
          <span className="font-serif text-[20px] tabular-nums">{ln.sessions}</span>
        </ProgressRing>
        <div>
          <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-ink-3">These 14 days</p>
          <p className="font-serif text-[22px] leading-snug">
            <CountUp value={ln.minutes} /> minutes learned
          </p>
          <p className="text-[13px] text-ink-3">
            {ln.sessions} session{ln.sessions === 1 ? '' : 's'} · {ln.completed} completed as planned
          </p>
        </div>
      </div>
      {ln.sessions ? (
        <CumulativeArea data={byDay} height="h-40" />
      ) : (
        <p className="text-[14.5px] text-ink-3 py-6 text-center">Your progression curve begins with your first session.</p>
      )}
    </Card>
  );
}

function SessionHome({ onStart }: { onStart: () => void }) {
  const today = toLocalDate();
  const todays = useLiveQuery(() => db.learningSessions.where('localDate').equals(today).toArray(), [today]);
  return (
    <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr] items-start">
      <Card className="relative overflow-hidden">
        <span className="absolute -right-12 -top-12 size-44 rounded-full bg-sky/60 blur-2xl" aria-hidden />
        <div className="relative size-12 rounded-2xl bg-sage-softer text-sage-strong grid place-items-center mb-4 float-slow">
          <Timer className="size-6" aria-hidden />
        </div>
        <h2 className="relative font-serif text-[26px] leading-snug mb-2">Start a learning session</h2>
        <p className="text-ink-2 text-[15.5px] mb-6">Pick a question, focus for as little as five minutes, then recall what you learned without looking. Interruptions are fine; pause any time.</p>
        <Button size="lg" onClick={onStart} data-testid="start-session">
          Begin
        </Button>
        {todays && todays.length > 0 && (
          <p className="mt-5 text-[14px] text-ink-3">
            Today: {todays.length} session{todays.length === 1 ? '' : 's'} · {todays.reduce((a, s) => a + s.duration, 0)} min
          </p>
        )}
      </Card>
      <LearningProgress />
    </div>
  );
}

// ───────────────────────────── Journal ─────────────────────────────

function Journal() {
  const [cat, setCat] = useState<'all' | 'academic' | 'independent'>('all');
  const [q, setQ] = useState('');
  const [revisionOnly, setRevisionOnly] = useState(false);
  const [editing, setEditing] = useState<LearningSession | null>(null);
  const [adding, setAdding] = useState(false);
  const sessions = useLiveQuery(() => db.learningSessions.orderBy('startTime').reverse().toArray(), []);

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (sessions ?? []).filter((s) => {
      if (cat !== 'all' && s.category !== cat) return false;
      if (revisionOnly && !s.markedForRevision) return false;
      if (!term) return true;
      return [s.subject, s.topic, s.question, s.resource, s.learningSummary, s.recallExplanation, s.unansweredQuestion, ...s.followUpQuestions].join(' ').toLowerCase().includes(term);
    });
  }, [sessions, cat, q, revisionOnly]);

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-5">
        <Segmented
          label="Filter by stream"
          value={cat}
          onChange={setCat}
          options={[
            { value: 'all', label: 'All' },
            { value: 'academic', label: 'Academic' },
            { value: 'independent', label: 'Independent' },
          ]}
        />
        <div className="relative flex-1">
          <Search className="size-4 absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search topics, questions, notes" aria-label="Search learning journal" className="pl-10" />
        </div>
      </div>
      <div className="flex items-center justify-between mb-4">
        <label className="flex items-center gap-2 text-[14px] text-ink-2">
          <input type="checkbox" checked={revisionOnly} onChange={(e) => setRevisionOnly(e.target.checked)} className="size-4 accent-[var(--sage-strong)]" />
          Marked for revision only
        </label>
        <Button variant="ghost" size="sm" onClick={() => setAdding(true)}>
          <Plus className="size-4" /> Log a past session
        </Button>
      </div>

      {sessions && list.length === 0 && (
        <Card>
          <EmptyState icon={<BookOpen className="size-5" />} title={sessions.length ? 'No matching sessions' : 'Your learning journal is empty'}>
            {sessions.length ? 'Try a different filter or search term.' : 'Start a session from the Session tab, or log one you already did.'}
          </EmptyState>
        </Card>
      )}

      <ul className="space-y-3 stagger">
        {list.map((s) => (
          <li key={s.id}>
            <button onClick={() => setEditing(s)} className="lift w-full text-left rounded-[24px] bg-surface border border-line/60 shadow-soft p-4 sm:p-5 hover:border-sage/40">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <Pill tone={s.category === 'academic' ? 'sage' : 'clay'}>{s.category === 'academic' ? 'Academic' : 'Independent'}</Pill>
                    {s.subject && <span className="text-[13px] text-ink-3">{s.subject}</span>}
                    {s.markedForRevision && (
                      <span className="inline-flex items-center gap-1 text-[12.5px] text-ink-2">
                        <Bookmark className="size-3.5" aria-hidden /> Revise
                      </span>
                    )}
                  </div>
                  <h3 className="font-medium text-[16px] leading-snug">{s.topic || s.question || 'Learning session'}</h3>
                  {s.question && s.topic && <p className="text-[14px] text-ink-2 mt-0.5">{s.question}</p>}
                </div>
                <div className="text-right shrink-0 text-[13px] text-ink-3 tabular-nums">
                  <div>{formatShortDate(s.localDate)}</div>
                  <div>
                    {s.duration} min{!s.completed && ' · partial'}
                  </div>
                </div>
              </div>
            </button>
          </li>
        ))}
      </ul>
      <SessionEditor open={!!editing || adding} session={editing} onClose={() => (setEditing(null), setAdding(false))} />
    </div>
  );
}

function SessionEditor({ open, session, onClose }: { open: boolean; session: LearningSession | null; onClose: () => void }) {
  const profile = useProfile();
  const [f, setF] = useState<Omit<LearningSession, 'id' | 'createdAt' | 'updatedAt'> & Partial<LearningSession>>(() => blankPast());
  const [followUp, setFollowUp] = useState('');
  useEffect(() => {
    if (open) setF(session ? { ...session } : blankPast());
    setFollowUp('');
  }, [open, session]);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const subjects = (f.category === 'academic' ? [...ACADEMIC_SUBJECTS, ...profile.customAcademic] : [...INDEPENDENT_SUBJECTS, ...profile.customIndependent]).map((s) => ({ value: s, label: s }));

  const save = async () => {
    const rec = { ...f, startTime: f.startTime.slice(0, 10) === f.localDate ? f.startTime : timestampFor(f.localDate) };
    if (session) await patchRecord(db.learningSessions, session.id, rec);
    else await saveRecord(db.learningSessions, rec);
    toast('Session saved');
    onClose();
  };
  const remove = async () => {
    if (session) await db.learningSessions.delete(session.id);
    toast('Session deleted');
    onClose();
  };
  const toLibrary = async () => {
    const question = f.unansweredQuestion.trim() || f.question.trim();
    if (!question) return toast('Add a question first');
    await saveRecord(db.knowledgeItems, { ...emptyKnowledge(), question, concepts: f.subject ? [f.subject] : [], sourceSessionId: session?.id ?? null });
    toast('Added to your library');
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      wide
      title={session ? 'Learning session' : 'Log a past session'}
      footer={
        <div className="flex items-center gap-3">
          {session && (
            <ConfirmButton onConfirm={remove} confirmText="Delete?">
              <Trash2 className="size-4" /> Delete
            </ConfirmButton>
          )}
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save}>Save</Button>
        </div>
      }
    >
      <div className="space-y-6 pt-1">
        {session && <p className="text-[13px] text-ink-3">Started {timeFromTimestamp(session.startTime)} · {session.plannedMinutes} min planned</p>}
        <DateField value={f.localDate} onChange={(v) => set('localDate', v)} max={toLocalDate()} />
        <TextField label="What I was learning" value={f.topic} onChange={(v) => set('topic', v)} />
        <TextField label="Question" value={f.question} onChange={(v) => set('question', v)} />
        <Segmented
          label="Stream"
          value={f.category}
          onChange={(v) => set('category', v)}
          options={[
            { value: 'academic', label: 'Academic' },
            { value: 'independent', label: 'Independent' },
          ]}
        />
        <Chips label="Subject" options={subjects.some((s) => s.value === f.subject) || !f.subject ? subjects : [...subjects, { value: f.subject, label: f.subject }]} value={f.subject || null} onChange={(v) => set('subject', v ?? '')} size="sm" />
        <TextField label="Resource" value={f.resource} onChange={(v) => set('resource', v)} />
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1.5">
            <span className="block text-[15px] font-medium">Planned (min)</span>
            <Input type="number" min={1} value={f.plannedMinutes} onChange={(e) => set('plannedMinutes', Math.max(1, Number(e.target.value) || 1))} />
          </label>
          <label className="space-y-1.5">
            <span className="block text-[15px] font-medium">Focused (min)</span>
            <Input type="number" min={0} value={f.duration} onChange={(e) => set('duration', Math.max(0, Number(e.target.value) || 0))} />
          </label>
        </div>
        <Chips
          label="Completed as planned?"
          options={[
            { value: 'yes', label: 'Yes' },
            { value: 'no', label: 'Not this time' },
          ]}
          value={f.completed ? 'yes' : 'no'}
          onChange={(v) => set('completed', v === 'yes')}
        />
        <TextField multiline label="Three things I learned" value={f.learningSummary} onChange={(v) => set('learningSummary', v)} rows={3} />
        <TextField multiline label="In my own words" value={f.recallExplanation} onChange={(v) => set('recallExplanation', v)} />
        <TextField multiline rows={2} label="Example" value={f.example} onChange={(v) => set('example', v)} />
        <TextField multiline rows={2} label="Unanswered question" value={f.unansweredQuestion} onChange={(v) => set('unansweredQuestion', v)} />
        <Scale label="Focus" value={f.focusRating} onChange={(v) => set('focusRating', v)} low="Scattered" high="Absorbed" />
        <Scale label="Natural interest" value={f.naturalInterestRating} onChange={(v) => set('naturalInterestRating', v)} low="Had to push" high="Fascinated" />
        <Scale label="Difficulty" value={f.difficultyRating} onChange={(v) => set('difficultyRating', v)} low="Easy" high="Very hard" />
        <Scale label="Explain from memory" value={f.explainRating} onChange={(v) => set('explainRating', v)} low="Not yet" high="Clearly" />
        <EnergySlider label="Energy before" value={f.energyBefore} onChange={(v) => set('energyBefore', v)} />
        <EnergySlider label="Energy after" value={f.energyAfter} onChange={(v) => set('energyAfter', v)} />

        <div className="space-y-2">
          <div className="text-[15px] font-medium">Follow-up questions</div>
          {f.followUpQuestions.length > 0 && (
            <ul className="space-y-1.5">
              {f.followUpQuestions.map((x, i) => (
                <li key={i} className="flex items-start justify-between gap-2 rounded-xl bg-surface-2/70 px-3 py-2 text-[15px]">
                  {x}
                  <button className="text-ink-3 text-[13px]" onClick={() => set('followUpQuestions', f.followUpQuestions.filter((_, j) => j !== i))} aria-label={`Remove question ${x}`}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <Input
              value={followUp}
              onChange={(e) => setFollowUp(e.target.value)}
              placeholder="Add a follow-up question"
              aria-label="Follow-up question"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && followUp.trim()) {
                  set('followUpQuestions', [...f.followUpQuestions, followUp.trim()]);
                  setFollowUp('');
                }
              }}
            />
            <Button
              variant="secondary"
              onClick={() => {
                if (!followUp.trim()) return;
                set('followUpQuestions', [...f.followUpQuestions, followUp.trim()]);
                setFollowUp('');
              }}
              aria-label="Add follow-up question"
            >
              <Plus className="size-4" />
            </Button>
          </div>
        </div>
        <label className="flex items-center gap-3 text-[15px]">
          <input type="checkbox" checked={f.markedForRevision} onChange={(e) => set('markedForRevision', e.target.checked)} className="size-5 accent-[var(--sage-strong)]" />
          Mark for later revision
        </label>
        <Button variant="quiet" size="sm" onClick={toLibrary}>
          <Lightbulb className="size-4" /> Add question to library
        </Button>
      </div>
    </Sheet>
  );
}

function blankPast() {
  const d = toLocalDate();
  return {
    localDate: d,
    startTime: timestampFor(d),
    endTime: null,
    category: 'independent' as const,
    subject: '',
    topic: '',
    question: '',
    resource: '',
    plannedMinutes: 10,
    duration: 10,
    focusRating: null,
    naturalInterestRating: null,
    difficultyRating: null,
    energyBefore: null,
    energyAfter: null,
    explainRating: null,
    learningSummary: '',
    recallExplanation: '',
    example: '',
    unansweredQuestion: '',
    followUpQuestions: [],
    markedForRevision: false,
    completed: true,
  };
}

// ───────────────────────────── Library ─────────────────────────────

function Library() {
  const items = useLiveQuery(() => db.knowledgeItems.orderBy('createdAt').reverse().toArray(), []);
  const [editing, setEditing] = useState<KnowledgeItem | null>(null);
  const [adding, setAdding] = useState(false);
  const [concept, setConcept] = useState<string | null>(null);
  const byId = useMemo(() => new Map((items ?? []).map((i) => [i.id, i])), [items]);
  const concepts = useMemo(() => {
    const m = new Map<string, number>();
    (items ?? []).forEach((i) => i.concepts.forEach((c) => m.set(c, (m.get(c) ?? 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [items]);
  const shown = (items ?? []).filter((i) => !concept || i.concepts.includes(concept));

  return (
    <div>
      <div className="flex items-start justify-between gap-3 mb-4">
        <p className="text-ink-2 text-[15px] max-w-lg">Questions and discoveries from your learning. Connect related ideas so they build on each other.</p>
        <Button onClick={() => setAdding(true)} size="sm">
          <Plus className="size-4" /> Add
        </Button>
      </div>
      {concepts.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-5" role="group" aria-label="Filter by concept">
          {concepts.map(([c, n]) => (
            <button
              key={c}
              onClick={() => setConcept(concept === c ? null : c)}
              aria-pressed={concept === c}
              className={cn('rounded-full border px-3 py-1.5 text-[13.5px]', concept === c ? 'bg-sage-soft border-sage font-medium' : 'bg-surface border-line text-ink-2')}
            >
              {c} <span className="text-ink-3">{n}</span>
            </button>
          ))}
        </div>
      )}
      {items && shown.length === 0 && (
        <Card>
          <EmptyState icon={<Lightbulb className="size-5" />} title="No questions yet">
            Add a question you want to understand, or send an unanswered question here from a learning session.
          </EmptyState>
        </Card>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {shown.map((i) => (
          <button key={i.id} onClick={() => setEditing(i)} className="lift text-left rounded-[24px] bg-surface border border-line/60 shadow-soft p-5 hover:border-sage/40">
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-serif text-[19px] leading-snug">{i.question || 'Untitled'}</h3>
              {i.markedForRevision && <Bookmark className="size-4 text-ink-3 shrink-0 mt-1" aria-label="Marked for revision" />}
            </div>
            {i.answer && <p className="text-[14.5px] text-ink-2 mt-2 line-clamp-3">{i.answer}</p>}
            {i.concepts.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-3">
                {i.concepts.map((c) => (
                  <Pill key={c}>{c}</Pill>
                ))}
              </div>
            )}
            {i.linkedIds.length > 0 && (
              <p className="mt-3 text-[13px] text-ink-3 flex items-start gap-1.5">
                <Link2 className="size-3.5 mt-0.5 shrink-0" aria-hidden />
                <span>{i.linkedIds.map((id) => byId.get(id)?.question).filter(Boolean).join(' · ')}</span>
              </p>
            )}
          </button>
        ))}
      </div>
      <KnowledgeEditor open={!!editing || adding} item={editing} all={items ?? []} onClose={() => (setEditing(null), setAdding(false))} />
    </div>
  );
}

function KnowledgeEditor({ open, item, all, onClose }: { open: boolean; item: KnowledgeItem | null; all: KnowledgeItem[]; onClose: () => void }) {
  const [f, setF] = useState(emptyKnowledge);
  const [conceptText, setConceptText] = useState('');
  useEffect(() => {
    if (!open) return;
    const base = item ? { ...item } : emptyKnowledge();
    setF(base);
    setConceptText(base.concepts.join(', '));
  }, [open, item]);
  const others = all.filter((x) => x.id !== item?.id);

  const save = async () => {
    const concepts = conceptText.split(',').map((s) => s.trim()).filter(Boolean);
    const rec = { ...f, concepts };
    let id = item?.id;
    if (item) await patchRecord(db.knowledgeItems, item.id, rec);
    else id = (await saveRecord(db.knowledgeItems, rec)).id;
    // keep links two-way so connections show from both sides
    await db.transaction('rw', db.knowledgeItems, async () => {
      for (const o of others) {
        const linked = rec.linkedIds.includes(o.id);
        const has = o.linkedIds.includes(id!);
        if (linked && !has) await db.knowledgeItems.update(o.id, { linkedIds: [...o.linkedIds, id!] });
        if (!linked && has) await db.knowledgeItems.update(o.id, { linkedIds: o.linkedIds.filter((x) => x !== id) });
      }
    });
    toast('Saved to library');
    onClose();
  };
  const remove = async () => {
    if (!item) return;
    await db.transaction('rw', db.knowledgeItems, async () => {
      await db.knowledgeItems.delete(item.id);
      for (const o of others) if (o.linkedIds.includes(item.id)) await db.knowledgeItems.update(o.id, { linkedIds: o.linkedIds.filter((x) => x !== item.id) });
    });
    toast('Removed');
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      wide
      title={item ? 'Question' : 'New question'}
      footer={
        <div className="flex items-center gap-3">
          {item && (
            <ConfirmButton onConfirm={remove} confirmText="Delete?">
              <Trash2 className="size-4" /> Delete
            </ConfirmButton>
          )}
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!f.question.trim()}>
            Save
          </Button>
        </div>
      }
    >
      <div className="space-y-6 pt-1">
        <TextField label="Question or discovery" value={f.question} onChange={(v) => setF({ ...f, question: v })} placeholder="Why do interest rate changes affect bond prices?" autoFocus={!item} />
        <TextField multiline label="What I understand so far" optional value={f.answer} onChange={(v) => setF({ ...f, answer: v })} rows={4} />
        <TextField label="Related concepts" optional hint="Separate with commas" value={conceptText} onChange={setConceptText} placeholder="Interest rates, duration, fixed income" />
        {others.length > 0 && (
          <Chips label="Connect to" optional multiple options={others.map((o) => ({ value: o.id, label: o.question.length > 60 ? o.question.slice(0, 57) + '…' : o.question }))} value={f.linkedIds} onChange={(v) => setF({ ...f, linkedIds: v })} size="sm" />
        )}
        <label className="flex items-center gap-3 text-[15px]">
          <input type="checkbox" checked={f.markedForRevision} onChange={(e) => setF({ ...f, markedForRevision: e.target.checked })} className="size-5 accent-[var(--sage-strong)]" />
          Mark for later revision
        </label>
        {item?.sourceSessionId && (
          <p className="text-[13px] text-ink-3 flex items-center gap-1.5">
            <Pencil className="size-3.5" aria-hidden /> Came from a learning session
          </p>
        )}
      </div>
    </Sheet>
  );
}
