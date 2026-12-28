import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Bell, BellOff, Check, Coffee, Download, Pause, Play, Trash2 } from 'lucide-react';
import { Button, Card, Chips, Collapsible, ConfirmButton, Input, Pill, TextArea, TextField, cn, toast } from '../components/ui';
import {
  BURSTS, DEEP_HOURS, MAX_TOTAL, MIN_TOTAL, RESTS, STAGE_HELP, blocksToDo, buildPhases, deepScore, diveMarkdown, doneBlocks, focusMinutes, guideFromTitle, guideFromTopic, guidePrompt, hours, isFocus,
  parseGuide, roundsOf, wordCount, writingPrompt,
} from '../lib/deep';
import { db, newId, saveRecord } from '../lib/db';
import { formatShortDate, nowTimestamp, toLocalDate } from '../lib/date';
import { download } from '../lib/export';
import { emptyLearning } from '../lib/factories';
import { navigate, useDraftState } from '../lib/hooks';
import { currentWeek, isHttps, topicKey, type StudyPlan } from '../lib/study';
import type { DeepDive, DeepGuide, DeepPhase, DeepPhaseKind, StudyTopic } from '../lib/types';
import { TimerRing, fmt } from './LearningSession';
import { Bar, CheckResult, ClaudeCheck, CopyButton, H, OutLink } from './study-parts';

export const DEEP_KEY = 'deep-dive';
export const openDeep = (pick?: string) => navigate('/learn?' + new URLSearchParams({ tab: 'week', view: 'deep', ...(pick ? { pick } : {}) }).toString());

/** The dive on screen. The clock is kept apart from the saved record. */
export interface ActiveDive {
  dive: DeepDive;
  startedAt: string;
  runningSince: number | null;
}

const LABEL: Record<DeepPhaseKind, string> = { learn: 'Learn', test: 'Test yourself', write: 'Write', check: 'Check your writing', break: 'Break', wrap: 'Close it out' };

const spent = (a: ActiveDive, now = Date.now()) => (a.dive.spentMs[a.dive.at] ?? 0) + (a.runningSince ? now - a.runningSince : 0);

/** Moves the running clock into the record, so nothing is lost when a step ends. */
function bank(a: ActiveDive): DeepDive {
  const spentMs = [...a.dive.spentMs];
  spentMs[a.dive.at] = spent(a);
  return { ...a.dive, spentMs: Array.from(spentMs, (x) => x ?? 0) };
}

// ───────────────────────────── sound ─────────────────────────────

let audio: AudioContext | null = null;
/** Browsers only allow sound after a press, so this runs inside button handlers. */
function readySound() {
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {
    /* no sound on this device: the screen still says when time is up */
  }
}
function chime() {
  if (!audio) return;
  [660, 880].forEach((f, i) => {
    const t = audio!.currentTime + i * 0.25;
    const o = audio!.createOscillator();
    const g = audio!.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    o.connect(g).connect(audio!.destination);
    o.start(t);
    o.stop(t + 0.75);
  });
}

// ───────────────────────────── entry ─────────────────────────────

export function DeepDivePage({ plan, dives, today, pick }: { plan: StudyPlan; dives: DeepDive[]; today: string; pick: string | null }) {
  const { value: active, setValue: setActive } = useDraftState<ActiveDive | null>(DEEP_KEY, () => null);
  if (active) return <Session a={active} set={setActive} plan={plan} />;
  return (
    <>
      <Setup key={pick ?? ''} plan={plan} dives={dives} today={today} pick={pick} onStart={setActive} />
      {dives.length > 0 && (
        <section className="space-y-3">
          <H>Your deep dives</H>
          <p className="text-ink-2 text-[15px]">{hours(dives.reduce((n, d) => n + focusMinutes(d), 0))} of focused work so far.</p>
          {dives.map((d) => (
            <DiveCard key={d.id} dive={d} plan={plan} onContinue={d.finished ? undefined : () => (readySound(), setActive({ dive: d, startedAt: nowTimestamp(), runningSince: Date.now() }))} />
          ))}
        </section>
      )}
    </>
  );
}

function findTopic(plan: StudyPlan, key: string): { week: number; topic: StudyTopic } | null {
  for (const w of Object.values(plan.files)) for (const topic of w.topics) if (topicKey(w.week, topic.id) === key) return { week: w.week, topic };
  return null;
}

// ───────────────────────────── set up ─────────────────────────────

const OWN = 'own';
interface Prefs {
  total: number;
  burst: number;
  rest: number;
}

function Setup({ plan, dives, today, pick, onStart }: { plan: StudyPlan; dives: DeepDive[]; today: string; pick: string | null; onStart: (a: ActiveDive) => void }) {
  const { value: p, setValue: setP } = useDraftState<Prefs>('deep-prefs', () => ({ total: 180, burst: 45, rest: 10 }));
  const weeks = Object.values(plan.files).sort((a, b) => b.week - a.week);
  const cur = currentWeek(plan, today);
  const [key, setKey] = useState(() => (pick && (pick === OWN || findTopic(plan, pick)) ? pick : cur ? topicKey(cur.week, cur.topics[0].id) : OWN));
  const { value: own, setValue: setOwn } = useDraftState<{ title: string; question: string; guide: DeepGuide | null }>('deep-own', () => ({ title: '', question: '', guide: null }));
  const [custom, setCustom] = useState(DEEP_HOURS.includes(p.total / 60) ? '' : String(p.total / 60));
  const [writing, setWriting] = useState<number | null>(null);
  const [error, setError] = useState('');

  const found = key === OWN ? null : findTopic(plan, key);
  const title = found ? found.topic.title : own.title.trim();
  const guide = useMemo(() => (found ? (found.topic.deep ?? guideFromTopic(found.topic)) : (own.guide ?? guideFromTitle(title || 'this topic'))), [found?.topic, own.guide, title]); // eslint-disable-line react-hooks/exhaustive-deps
  // Earlier dives count for the same weekly topic, or the same topic of your own with the same guide.
  const before = dives.filter((d) => (found ? d.topicKey === key : d.topicKey === '' && d.title.toLowerCase() === title.toLowerCase() && d.guide.blocks.length === guide.blocks.length));
  const done = doneBlocks(key, before.map((d) => ({ ...d, topicKey: key })));
  const total = Math.min(MAX_TOTAL, Math.max(MIN_TOTAL, p.total));
  const phases = buildPhases(total, p.burst, p.rest, blocksToDo(guide, done));
  // Short sessions suggest a memo, longer ones an essay or a paper.
  const suggested = Math.min(guide.write.length - 1, total < 240 ? 0 : total < 360 ? 1 : 2);
  const w = Math.min(guide.write.length - 1, writing ?? suggested);
  const hasWriting = phases.some((x) => x.kind === 'write');
  const last = before.find((d) => d.writing === w && d.draft.trim() && d.guide.write[w]?.title === guide.write[w].title);

  const start = async () => {
    if (!title) return setError('Name the topic you want to study.');
    readySound();
    const ts = nowTimestamp();
    const dive: DeepDive = {
      id: newId(), createdAt: ts, updatedAt: ts,
      topicKey: found ? key : '', week: found?.week ?? 0, localDate: toLocalDate(), title,
      stream: found?.topic.stream ?? 'independent', subject: found?.topic.subject ?? '',
      guide, totalMinutes: total, phases, at: 0, spentMs: phases.map(() => 0), notes: {}, answers: {},
      writing: w, draft: last?.draft ?? '', ticks: [], takeaway: '', next: '', check: null, finished: false,
    };
    onStart({ dive, startedAt: ts, runningSince: Date.now() });
    await saveRecord(db.deepDives, dive);
  };

  return (
    <>
      <Card className="bg-sage-softer border-sage/20">
        <h2 className="font-serif text-[28px] leading-tight">Go deep on one topic</h2>
        <p className="text-ink-2 mt-1.5 mb-5 max-w-2xl">Learn, test yourself, take a break, and repeat until your time is up. You finish with a memo, essay or paper you can keep.</p>
        <div className="space-y-6">
          <label className="block space-y-1.5 text-[15px] font-medium">
            What do you want to major on?
            <select className="w-full h-12 rounded-2xl bg-surface px-4 text-ink border border-line" value={key} onChange={(e) => (setKey(e.target.value), setWriting(null), setError(''))}>
              {weeks.map((x) => (
                <optgroup key={x.week} label={x.label}>
                  {x.topics.map((t) => (
                    <option key={t.id} value={topicKey(x.week, t.id)}>
                      {t.title}
                    </option>
                  ))}
                </optgroup>
              ))}
              <option value={OWN}>A topic of my own</option>
            </select>
          </label>
          {key === OWN && <OwnTopic own={own} setOwn={setOwn} />}
          <div className="space-y-2">
            <Chips
              label="How long do you have?"
              value={custom === '' ? String(total / 60) : 'custom'}
              onChange={(v) => {
                if (!v) return;
                if (v === 'custom') setCustom(String(p.total / 60));
                else {
                  setCustom('');
                  setP((x) => ({ ...x, total: Number(v) * 60 }));
                }
              }}
              options={[...DEEP_HOURS.map((h) => ({ value: String(h), label: `${h} hours` })), { value: 'custom', label: 'Other' }]}
            />
            {custom !== '' && (
              <label className="flex items-center gap-2">
                <Input
                  type="number"
                  inputMode="decimal"
                  min={MIN_TOTAL / 60}
                  max={MAX_TOTAL / 60}
                  step={0.5}
                  value={custom}
                  className="!w-28"
                  onChange={(e) => {
                    setCustom(e.target.value);
                    const n = Math.round(Number(e.target.value) * 60);
                    if (n >= MIN_TOTAL && n <= MAX_TOTAL) setP((x) => ({ ...x, total: n }));
                  }}
                />
                <span className="text-ink-2">
                  hours, from {MIN_TOTAL / 60} to {MAX_TOTAL / 60}
                </span>
              </label>
            )}
          </div>
          <div className="flex flex-wrap gap-x-8 gap-y-6">
            <Chips label="Length of each burst" value={String(p.burst)} onChange={(v) => v && setP((x) => ({ ...x, burst: Number(v), rest: v === '30' ? 5 : 10 }))} options={BURSTS.map((n) => ({ value: String(n), label: `${n} min` }))} />
            <Chips label="Breaks" value={String(p.rest)} onChange={(v) => v && setP((x) => ({ ...x, rest: Number(v) }))} options={RESTS.map((n) => ({ value: String(n), label: `${n} min` }))} />
          </div>
          {hasWriting && (
            <div>
              <Chips label="What will you write?" value={String(w)} onChange={(v) => v && setWriting(Number(v))} options={guide.write.map((x, i) => ({ value: String(i), label: x.kind }))} />
              <p className="text-[15px] text-ink-2 mt-2">
                “{guide.write[w].title}”, for {lower(guide.write[w].reader)}.{last && ' Your last draft will be waiting for you.'}
              </p>
            </div>
          )}
        </div>
      </Card>

      <Card data-testid="deep-plan">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <H>Your {hours(total)}</H>
          <span className="text-[14px] text-ink-3">Start now and finish about {clock(total)}</span>
        </div>
        <p className="text-ink-2 mt-1 mb-4">{guide.question}</p>
        {done.size > 0 && (
          <p className="text-[15px] mb-4">
            {done.size >= guide.blocks.length ? 'You have covered every part, so this dive refreshes them.' : `You have covered ${done.size} of ${guide.blocks.length} parts. This dive starts with the next one.`}
          </p>
        )}
        <Strip phases={phases} />
        <Rounds phases={phases} guide={guide} writing={w} />
        {error && (
          <p role="alert" className="mt-4">
            {error}
          </p>
        )}
        <Button size="lg" className="mt-5" onClick={() => void start()} data-testid="start-deep">
          <Play className="size-5" /> Start the deep dive
        </Button>
        <p className="text-[14px] text-ink-3 mt-3">You can pause, close the app or finish early. Your work is kept.</p>
      </Card>
    </>
  );
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const clock = (min: number) => new Date(Date.now() + min * 60000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function OwnTopic({ own, setOwn }: { own: { title: string; question: string; guide: DeepGuide | null }; setOwn: (v: { title: string; question: string; guide: DeepGuide | null }) => void }) {
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');
  return (
    <div className="space-y-4">
      <TextField label="Topic" value={own.title} onChange={(title) => setOwn({ ...own, title, guide: null })} placeholder="e.g. How mobile lenders price risk" />
      <TextField label="What do you want to be able to do?" optional value={own.question} onChange={(question) => setOwn({ ...own, question })} />
      {own.guide ? (
        <p className="text-[15px] flex flex-wrap items-center gap-3">
          <Check className="size-4 text-sage-strong" aria-hidden /> Using the guide Claude wrote.
          <Button variant="ghost" size="sm" onClick={() => setOwn({ ...own, guide: null })}>
            Use the simple guide
          </Button>
        </p>
      ) : (
        <Collapsible title="Get a detailed guide from Claude" subtitle="Without it, you get a simple guide that works for any topic">
          <ol className="list-decimal pl-5 space-y-1.5 text-[15px]">
            <li>Copy the request. It holds only this topic.</li>
            <li>Paste it into Claude with web search on. Open the links it gives you, because some may be wrong.</li>
            <li>Paste the whole reply below.</li>
          </ol>
          <div className="flex flex-wrap gap-2">
            {own.title.trim() ? <CopyButton text={guidePrompt(own.title.trim(), own.question)}>Copy the request</CopyButton> : <p className="text-[15px] text-ink-2">Name the topic first.</p>}
            <OutLink href="https://claude.ai/new">Open Claude</OutLink>
          </div>
          <TextField multiline rows={4} label="Claude’s guide" value={reply} onChange={setReply} />
          {error && <p role="alert">{error}</p>}
          <Button
            onClick={() => {
              try {
                setOwn({ ...own, guide: parseGuide(reply) });
                setError('');
                toast('Guide added');
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            Use this guide
          </Button>
        </Collapsible>
      )}
    </div>
  );
}

const TONE: Record<DeepPhaseKind, string> = { learn: 'bg-sage-strong', test: 'bg-sage', write: 'bg-sage-strong', check: 'bg-sage', break: 'bg-clay-soft', wrap: 'bg-sage-soft' };

/** The whole session as one bar. Wider means longer. */
function Strip({ phases, at }: { phases: DeepPhase[]; at?: number }) {
  return (
    <div className="flex gap-[3px] h-2.5" aria-hidden>
      {phases.map((p, i) => p.min > 0 && <span key={i} className={cn('rounded-full min-w-1 transition-opacity', TONE[p.kind], at !== undefined && i > at && 'opacity-30')} style={{ flexGrow: p.min, flexBasis: 0 }} />)}
    </div>
  );
}

function Rounds({ phases, guide, writing }: { phases: DeepPhase[]; guide: DeepGuide; writing: number }) {
  const w = guide.write[writing];
  return (
    <ol className="mt-5 space-y-3">
      {phases.map((p, i) => {
        if (p.kind === 'test' || p.kind === 'check') return null;
        if (p.kind === 'break')
          return (
            <li key={i} className="text-[14px] text-ink-3 flex items-center gap-2 pl-11">
              <Coffee className="size-4" aria-hidden /> {p.min} min break
            </li>
          );
        const test = phases[i + 1];
        const name = p.kind === 'learn' ? guide.blocks[p.block!].title : p.kind === 'write' ? `${w.kind}: ${lower(p.stage!)}` : 'Close it out';
        return (
          <li key={i} className="flex gap-3">
            <span className="size-8 shrink-0 rounded-full bg-sage-soft text-sage-strong grid place-items-center text-[14px] font-medium" aria-hidden>
              {p.round || <Check className="size-4" />}
            </span>
            <span>
              <span className="block font-medium text-[15.5px]">{name}</span>
              <span className="block text-[14px] text-ink-2">
                {p.kind === 'learn' ? `${p.min} min to learn, then a ${test.min}-minute test` : p.kind === 'write' ? `${p.min} min to write, then ${test.min} min to check it` : `${p.min ? `${p.min} min to s` : 'S'}ay what you learned and choose the next question`}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// ───────────────────────────── the session ─────────────────────────────

function Session({ a, set, plan }: { a: ActiveDive; set: (v: ActiveDive | null | ((p: ActiveDive | null) => ActiveDive | null)) => void; plan: StudyPlan }) {
  const { dive } = a;
  const phase = dive.phases[dive.at];
  const { value: prefs, setValue: setPrefs } = useDraftState('deep-sound', () => ({ on: true }));
  const [, tick] = useState(0);
  useEffect(() => {
    if (!a.runningSince) return;
    const id = setInterval(() => tick((x) => x + 1), 500);
    return () => clearInterval(id);
  }, [a.runningSince]);
  useEffect(() => {
    window.scrollTo({ top: 0 }); // braces matter: newer browsers return a promise here, which is not a cleanup
  }, [dive.at]);

  const ms = spent(a);
  const target = phase.min * 60000;
  const over = target > 0 && ms >= target;
  // Rings once when a step's time ends on screen, never on reopening a step that already ended.
  const [rang, setRang] = useState(() => (over ? dive.at : -1));
  useEffect(() => {
    if (!over || rang === dive.at) return;
    setRang(dive.at);
    if (prefs.on) chime();
  }, [over, rang, dive.at, prefs.on]);

  const patch = (fn: (d: DeepDive) => Partial<DeepDive>) => set((p) => p && { ...p, dive: { ...p.dive, ...fn(p.dive) } });
  const goTo = async (at: number) => {
    readySound();
    const next = { ...bank(a), at };
    set({ ...a, dive: next, runningSince: Date.now() });
    await saveRecord(db.deepDives, next);
  };
  const pause = async () => {
    const next = bank(a);
    set({ ...a, dive: next, runningSince: null });
    await saveRecord(db.deepDives, next);
  };
  const finish = async () => {
    const d = { ...bank(a), finished: true };
    try {
      await saveRecord(db.deepDives, d);
    } catch {
      return toast('This did not save. Your work is still here, so try again.');
    }
    const min = focusMinutes(d);
    // Counts in the learning journal and charts like any other session.
    if (min > 0)
      await saveRecord(db.learningSessions, {
        ...emptyLearning(d.localDate), id: `deep-${d.id}`, startTime: d.createdAt, endTime: nowTimestamp(), category: d.stream, subject: d.subject, topic: d.title, question: d.guide.question, resource: 'Deep dive',
        plannedMinutes: d.phases.filter(isFocus).reduce((n, p) => n + p.min, 0), duration: min, learningSummary: d.takeaway, unansweredQuestion: d.next, completed: true,
      });
    set(null);
    toast('Deep dive saved');
  };

  const last = dive.phases.length - 1;
  const after = dive.phases[dive.at + 1];
  const left = dive.phases.slice(dive.at + 1).reduce((n, p) => n + p.min, 0) + Math.max(0, target - ms) / 60000;
  const nextLabel = !after ? '' : after.kind === 'break' ? 'Take your break' : after.kind === 'test' ? 'Test yourself' : after.kind === 'check' ? 'Check it' : after.kind === 'wrap' ? 'Close it out' : 'Start the next burst';
  const facts = dive.topicKey ? (findTopic(plan, dive.topicKey)?.topic.facts ?? []) : [];

  return (
    <div className="space-y-5" data-testid="deep-session">
      <header>
        <p className="text-[14px] text-ink-3">
          {dive.title}
          {phase.round > 0 && ` · burst ${phase.round} of ${roundsOf(dive.phases)}`}
        </p>
        <div className="mt-3">
          <Strip phases={dive.phases} at={dive.at} />
        </div>
      </header>

      {phase.kind !== 'break' && (
        <div className="sticky top-2 z-20 rounded-[24px] bg-surface border border-line shadow-soft px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex-1 min-w-28">
            <p className="font-medium text-[15px]">{LABEL[phase.kind]}</p>
            <p className="text-[14px] text-ink-2 tabular-nums" role="timer" data-testid="deep-timer">
              {!target ? 'No time limit' : over ? 'Time’s up. Finish your thought.' : `${fmt(target - ms)} left`}
              {!a.runningSince && ' · paused'}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setPrefs((x) => ({ on: !x.on }))} aria-label={prefs.on ? 'Turn the sound off' : 'Turn the sound on'}>
            {prefs.on ? <Bell className="size-4" /> : <BellOff className="size-4" />}
          </Button>
          <PauseButton a={a} onPause={pause} onResume={() => (readySound(), set({ ...a, runningSince: Date.now() }))} />
          {target > 0 && (
            <div className="w-full">
              <Bar value={Math.round(Math.min(1, ms / target) * 100)} label="Time used in this step" />
            </div>
          )}
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {over ? `Time is up for ${LABEL[phase.kind].toLowerCase()}.` : ''}
      </p>

      {phase.kind === 'learn' && <LearnStep dive={dive} block={phase.block!} patch={patch} />}
      {phase.kind === 'test' && <TestStep key={dive.at} dive={dive} block={phase.block!} patch={patch} />}
      {phase.kind === 'write' && <WriteStep dive={dive} stage={phase.stage!} patch={patch} />}
      {phase.kind === 'check' && <CheckStep dive={dive} patch={patch} />}
      {phase.kind === 'break' && (
        <Card className="text-center">
          <H>Take a real break</H>
          <p className="text-ink-2 mt-1.5 mb-6">Stand up, drink some water and look at something far away. Leave the reading alone.</p>
          <TimerRing progress={Math.min(1, ms / target)} running={!!a.runningSince}>
            <div className="font-serif text-[48px] tabular-nums leading-none" role="timer" data-testid="deep-timer">
              {over ? '00:00' : fmt(target - ms)}
            </div>
            <div className="text-[14px] text-ink-3 mt-2">of {phase.min} min</div>
          </TimerRing>
          <p className="mt-5 mb-5 min-h-6">{over ? 'Ready when you are.' : ''}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <PauseButton a={a} onPause={pause} onResume={() => (readySound(), set({ ...a, runningSince: Date.now() }))} />
          </div>
        </Card>
      )}
      {phase.kind === 'wrap' && <WrapStep dive={dive} patch={patch} facts={facts} />}

      <div className="flex flex-wrap items-center gap-3">
        {after ? (
          <Button size="lg" onClick={() => void goTo(dive.at + 1)} data-testid="deep-next">
            {nextLabel} <ArrowRight className="size-4" />
          </Button>
        ) : (
          <Button size="lg" onClick={() => void finish()} data-testid="deep-finish">
            <Check className="size-4" /> Save this deep dive
          </Button>
        )}
        {dive.at > 0 && (
          <Button variant="ghost" onClick={() => void goTo(dive.at - 1)}>
            <ArrowLeft className="size-4" /> Back
          </Button>
        )}
        {after && after.kind !== 'wrap' && (
          <ConfirmButton variant="ghost" size="md" confirmText="Go to the last step?" onConfirm={() => void goTo(last)}>
            Finish early
          </ConfirmButton>
        )}
      </div>
      {after && <p className="text-[14px] text-ink-3">About {hours(left)} left. You could finish around {clock(left)}.</p>}
      {after && (
        <Collapsible title="See the whole plan">
          <Rounds phases={dive.phases} guide={dive.guide} writing={dive.writing} />
        </Collapsible>
      )}
    </div>
  );
}

function PauseButton({ a, onPause, onResume }: { a: ActiveDive; onPause: () => Promise<void>; onResume: () => void }) {
  return a.runningSince ? (
    <Button variant="secondary" size="sm" onClick={() => void onPause()}>
      <Pause className="size-4" /> Pause
    </Button>
  ) : (
    <Button size="sm" onClick={onResume}>
      <Play className="size-4" /> Resume
    </Button>
  );
}

type Patch = (fn: (d: DeepDive) => Partial<DeepDive>) => void;
interface StepProps {
  dive: DeepDive;
  patch: Patch;
}

function Part({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <Card as="article">
      <h3 className="font-serif text-[20px] mb-3">
        {n}. {title}
      </h3>
      {children}
    </Card>
  );
}

function LearnStep({ dive, block, patch }: StepProps & { block: number }) {
  const b = dive.guide.blocks[block];
  return (
    <>
      <div>
        <H>{b.title}</H>
        <p className="text-ink-2 mt-1 max-w-2xl">{b.aim}</p>
      </div>
      <Part n={1} title="Read or watch, with a question in mind">
        <ul className="divide-y divide-line/70">
          {b.read.map((r, i) => (
            <li key={i} className="py-3 first:pt-0 last:pb-0">
              <p className="font-medium">{r.name}</p>
              <p className="text-ink-2 text-[15px] mt-0.5 mb-2">{r.look}</p>
              {isHttps(r.url) && <OutLink href={r.url}>Open</OutLink>}
            </li>
          ))}
        </ul>
      </Part>
      <Part n={2} title="Make something with it">
        <p className="leading-relaxed">{b.do}</p>
      </Part>
      <Part n={3} title="Keep notes as you go">
        <TextArea rows={8} aria-label={`Notes on ${b.title}`} value={dive.notes[block] ?? ''} onChange={(e) => patch((d) => ({ notes: { ...d.notes, [block]: e.target.value } }))} placeholder="Key ideas, numbers, page references and questions" />
      </Part>
    </>
  );
}

function TestStep({ dive, block, patch }: StepProps & { block: number }) {
  const b = dive.guide.blocks[block];
  const get = (d: DeepDive, i: number) => d.answers[block]?.[i] ?? { text: '', shown: false, points: b.check[i].points.map(() => false) };
  const edit = (i: number, fn: (x: ReturnType<typeof get>) => Partial<ReturnType<typeof get>>) =>
    patch((d) => ({ answers: { ...d.answers, [block]: b.check.map((_, n) => (n === i ? { ...get(d, n), ...fn(get(d, n)) } : get(d, n))) } }));
  return (
    <>
      <div>
        <H>What do you remember?</H>
        <p className="text-ink-2 mt-1">Close your sources and notes. Answer first, then compare. A gap here shows you what to look at again.</p>
      </div>
      {b.check.map((c, i) => {
        const x = get(dive, i);
        const n = x.points.filter(Boolean).length;
        return (
          <Card key={i} as="article" data-testid="deep-question">
            <Pill tone={/scenario/i.test(c.kind) ? 'clay' : 'sage'}>{c.kind}</Pill>
            <h3 className="font-serif text-[20px] leading-snug mt-2 mb-3">{c.q}</h3>
            <TextArea rows={4} aria-label={`Your answer: ${c.q}`} value={x.text} onChange={(e) => edit(i, () => ({ text: e.target.value }))} placeholder="Write it here, or say it aloud" />
            {x.shown ? (
              <div className="mt-4 rounded-2xl bg-surface-2/60 p-4">
                <p className="font-medium mb-2">Tick what your answer had</p>
                <ul className="space-y-1">
                  {c.points.map((pt, j) => (
                    <li key={j}>
                      <label className="flex items-start gap-3 text-[15px] min-h-11 py-1.5 cursor-pointer">
                        <input type="checkbox" checked={!!x.points[j]} onChange={() => edit(i, (y) => ({ points: c.points.map((_, k) => (k === j ? !y.points[k] : !!y.points[k])) }))} className="size-5 mt-0.5 shrink-0 accent-[var(--sage-strong)]" />
                        {pt}
                      </label>
                    </li>
                  ))}
                </ul>
                <p className="text-[14px] text-ink-2 mt-2">
                  {n} of {c.points.length} points{n === c.points.length ? '. You have this one.' : '.'}
                </p>
              </div>
            ) : (
              <Button variant="secondary" size="sm" className="mt-3" onClick={() => edit(i, () => ({ shown: true }))}>
                Compare with a good answer
              </Button>
            )}
          </Card>
        );
      })}
    </>
  );
}

function Brief({ dive }: { dive: DeepDive }) {
  const w = dive.guide.write[dive.writing];
  return (
    <Card as="article">
      <Pill tone="clay">{w.kind}</Pill>
      <h3 className="font-serif text-[22px] leading-snug mt-2">{w.title}</h3>
      <p className="mt-2">{w.brief}</p>
      <p className="text-[15px] text-ink-2 mt-2">
        For: {lower(w.reader)}. Length: {w.words}.
      </p>
      <p className="font-medium mt-4">Outline</p>
      <ol className="list-decimal pl-5 text-[15px] text-ink-2 space-y-1 mt-1">
        {w.outline.map((o) => (
          <li key={o}>{o}</li>
        ))}
      </ol>
    </Card>
  );
}

function WriteStep({ dive, stage, patch }: StepProps & { stage: string }) {
  const notes = dive.guide.blocks.map((b, i) => ({ b, n: dive.notes[i]?.trim() })).filter((x) => x.n);
  return (
    <>
      <div>
        <H>{stage}</H>
        <p className="text-ink-2 mt-1">{STAGE_HELP[stage]}</p>
      </div>
      <Brief dive={dive} />
      {notes.length > 0 && (
        <Collapsible title="Your notes from this dive">
          {notes.map(({ b, n }) => (
            <div key={b.title}>
              <p className="font-medium">{b.title}</p>
              <p className="whitespace-pre-wrap break-words text-[15px] text-ink-2">{n}</p>
            </div>
          ))}
        </Collapsible>
      )}
      <Draft dive={dive} patch={patch} />
    </>
  );
}

function Draft({ dive, patch }: StepProps) {
  const words = wordCount(dive.draft);
  return (
    <div>
      <TextArea rows={16} aria-label={`Your ${dive.guide.write[dive.writing].kind.toLowerCase()}`} value={dive.draft} onChange={(e) => patch(() => ({ draft: e.target.value }))} placeholder="Start with your answer" />
      <p className="text-[14px] text-ink-3 mt-1.5">
        {words} {words === 1 ? 'word' : 'words'} · aim for {dive.guide.write[dive.writing].words}
      </p>
    </div>
  );
}

function CheckStep({ dive, patch }: StepProps) {
  const w = dive.guide.write[dive.writing];
  return (
    <>
      <div>
        <H>Read it as your reader would</H>
        <p className="text-ink-2 mt-1">Tick what is already true. Fix one thing that is not.</p>
      </div>
      <Card>
        <ul className="space-y-1">
          {w.checklist.map((c, i) => (
            <li key={i}>
              <label className="flex items-start gap-3 text-[15.5px] min-h-11 py-1.5 cursor-pointer">
                <input type="checkbox" checked={!!dive.ticks[i]} onChange={() => patch((d) => ({ ticks: w.checklist.map((_, n) => (n === i ? !d.ticks[n] : !!d.ticks[n])) }))} className="size-5 mt-0.5 shrink-0 accent-[var(--sage-strong)]" />
                {c}
              </label>
            </li>
          ))}
        </ul>
      </Card>
      <Draft dive={dive} patch={patch} />
    </>
  );
}

function WrapStep({ dive, patch, facts }: StepProps & { facts: string[] }) {
  const score = deepScore(dive);
  const missed = dive.guide.blocks.flatMap((b, i) => (dive.answers[i] ?? []).flatMap((x, n) => (x.shown && b.check[n] ? b.check[n].points.filter((_, k) => !x.points[k]) : [])));
  return (
    <>
      <Card>
        <H>Close it out</H>
        <p className="text-ink-2 mt-1 mb-5">
          {hours(focusMinutes(dive))} of focused work
          {score !== null && `, with ${score}% of the answer points covered`}
          {dive.draft.trim() && `, and ${wordCount(dive.draft)} words written`}.
        </p>
        <div className="space-y-5">
          <TextField multiline rows={3} label="What will you remember from today?" value={dive.takeaway} onChange={(takeaway) => patch(() => ({ takeaway }))} />
          <TextField multiline rows={2} label="What question do you want to answer next?" value={dive.next} onChange={(next) => patch(() => ({ next }))} />
        </div>
        {missed.length > 0 && (
          <div className="mt-5">
            <Collapsible title={`${missed.length} ${missed.length === 1 ? 'point' : 'points'} to look at again`}>
              <ul className="list-disc pl-5 text-[15px] text-ink-2 space-y-1">
                {missed.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </Collapsible>
          </div>
        )}
      </Card>
      {dive.draft.trim() && (
        <Collapsible title="Get feedback on your writing" subtitle="Now, or later from your saved dives">
          <ClaudeCheck prompt={writingPrompt(dive, facts)} holds="your writing, its brief and this topic’s facts" onSave={(check) => (patch(() => ({ check })), toast('Feedback saved'))} />
          {dive.check && <CheckResult c={dive.check} corrected="What works well" />}
        </Collapsible>
      )}
    </>
  );
}

// ───────────────────────────── saved dives ─────────────────────────────

export function DiveCard({ dive: d, plan, onContinue }: { dive: DeepDive; plan: StudyPlan; onContinue?: () => void }) {
  const [asking, setAsking] = useState(false);
  const score = deepScore(d);
  const w = d.guide.write[d.writing];
  const parts = d.guide.blocks.map((b, i) => ({ b, i, note: d.notes[i]?.trim(), answers: (d.answers[i] ?? []).filter((x) => x.shown || x.text.trim()) })).filter((x) => x.note || x.answers.length);
  const facts = d.topicKey ? (findTopic(plan, d.topicKey)?.topic.facts ?? []) : [];
  return (
    <Collapsible title={d.title} subtitle={`${formatShortDate(d.localDate)} · ${hours(focusMinutes(d))}${score === null ? '' : ` · ${score}% of points`}${d.draft.trim() ? ` · ${w.kind.toLowerCase()}, ${wordCount(d.draft)} words` : ''}${d.finished ? '' : ' · not finished'}`}>
      {onContinue && (
        <Button size="sm" onClick={onContinue}>
          <Play className="size-4" /> Continue
        </Button>
      )}
      {d.takeaway.trim() && (
        <div>
          <p className="font-medium">What you took away</p>
          <p className="whitespace-pre-wrap break-words text-[15px]">{d.takeaway}</p>
        </div>
      )}
      {d.next.trim() && (
        <div>
          <p className="font-medium">Next question</p>
          <p className="whitespace-pre-wrap break-words text-[15px]">{d.next}</p>
        </div>
      )}
      {parts.map(({ b, i, note }) => (
        <div key={i}>
          <p className="font-medium">{b.title}</p>
          {note && <p className="whitespace-pre-wrap break-words text-[15px] text-ink-2">{note}</p>}
          {b.check.map((c, n) => {
            const x = d.answers[i]?.[n];
            if (!x || (!x.shown && !x.text.trim())) return null;
            return (
              <div key={n} className="mt-3 text-[15px]">
                <p>{c.q}</p>
                {x.text.trim() && <p className="whitespace-pre-wrap break-words text-ink-2 mt-0.5">{x.text}</p>}
                {x.shown && (
                  <p className="text-[14px] text-ink-3 mt-0.5">
                    {x.points.filter(Boolean).length} of {c.points.length} points
                  </p>
                )}
              </div>
            );
          })}
        </div>
      ))}
      {d.draft.trim() && (
        <div>
          <p className="font-medium">
            {w.kind}: {w.title}
          </p>
          <p className="whitespace-pre-wrap break-words text-[15px] mt-1">{d.draft}</p>
        </div>
      )}
      {d.check && (
        <div>
          <p className="text-[14px] text-ink-3">Feedback{d.check.score === null ? '' : `: ${d.check.score}%`}</p>
          <CheckResult c={d.check} corrected="What works well" />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {d.finished && (
          <Button variant="secondary" size="sm" onClick={() => openDeep(d.topicKey || OWN)}>
            Go deeper on this
          </Button>
        )}
        {d.finished && d.draft.trim() && (
          <Button variant="quiet" size="sm" aria-expanded={asking} onClick={() => setAsking(!asking)}>
            Get feedback
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={() => download(`Deep dive ${d.localDate} ${d.title.replace(/[^\w -]/g, '')}.md`, diveMarkdown(d), 'text/markdown')}>
          <Download className="size-4" /> Download
        </Button>
        <ConfirmButton onConfirm={() => void db.deepDives.delete(d.id)} confirmText="Delete for good?">
          <Trash2 className="size-4" /> Delete
        </ConfirmButton>
      </div>
      {asking && (
        <ClaudeCheck
          prompt={writingPrompt(d, facts)}
          holds="your writing, its brief and this topic’s facts"
          onSave={async (check) => {
            await saveRecord(db.deepDives, { ...d, check });
            setAsking(false);
            toast('Feedback saved');
          }}
        />
      )}
    </Collapsible>
  );
}
