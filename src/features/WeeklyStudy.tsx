import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, ArrowRight, BookOpen, Camera, Check, Download, FileUp, FolderOpen, Timer, Trash2, X } from 'lucide-react';
import { Button, Card, Chips, Collapsible, ConfirmButton, EmptyState, Pill, TextArea, TextField, cn, toast } from '../components/ui';
import { db, newId, patchRecord, saveRecord } from '../lib/db';
import { formatShortDate, toLocalDate } from '../lib/date';
import { navigate, readDraft, useDraftState, useToday, writeDraft } from '../lib/hooks';
import { download } from '../lib/export';
import { emptyLearning } from '../lib/factories';
import { diveMarkdown, focusMinutes, hours } from '../lib/deep';
import {
  PASS, TIMES, checkPrompt, planPrompt, currentWeek, isHttps, loadBundledPlan, mergePlan, nextStep, openTopics, optionOrder, planProgress, selfCheck, topicKey, topicProgress,
  validateWeek, weekMarkdown, weekProgress, weekTarget, type StudyPlan, type StudyRecords, type TopicView,
} from '../lib/study';
import type { DeepDive, NoteCheck, StudyNote, StudySource, StudyTopic, StudyWeek } from '../lib/types';
import { DEEP_KEY, DeepDivePage, DiveCard, openDeep, type ActiveDive } from './DeepDive';
import { ACTIVE_SESSION_KEY } from './LearningSession';
import { Bar, CheckResult, ClaudeCheck, CopyButton, H, OutLink, Row } from './study-parts';

type View = 'now' | 'deep' | 'topics' | 'sources' | 'folder' | 'progress';
interface Data extends StudyRecords {
  plan: StudyPlan;
  sources: StudySource[];
  dives: DeepDive[];
}

const go = (q: Record<string, string>) => navigate('/learn?' + new URLSearchParams({ tab: 'week', ...q }).toString());
const openTopic = (week: number, t: StudyTopic, part: TopicView = 'learn') => go({ topic: topicKey(week, t.id), part });

function useStudy(): { data: Data | null; failed: boolean } {
  const [base, setBase] = useState<StudyPlan | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let on = true;
    loadBundledPlan().then(
      (p) => on && setBase(p),
      () => on && (setFailed(true), setBase({ weeks: [], files: {} })),
    );
    return () => {
      on = false;
    };
  }, []);
  const rows = useLiveQuery(async () => {
    const [added, steps, quizzes, notes, sources, dives] = await Promise.all([
      db.studyWeeks.toArray(),
      db.studySteps.toArray(),
      db.studyQuizzes.orderBy('createdAt').reverse().toArray(),
      db.studyNotes.orderBy('createdAt').reverse().toArray(),
      db.studySources.orderBy('createdAt').reverse().toArray(),
      db.deepDives.orderBy('createdAt').reverse().toArray(),
    ]);
    return { added, steps, quizzes, notes, sources, dives };
  }, []);
  const data = useMemo(() => {
    if (!base || !rows) return null;
    const { added, ...rest } = rows;
    return { ...rest, plan: mergePlan(base, added.map((a) => a.data)) };
  }, [base, rows]);
  return { data, failed };
}

export function WeeklyStudy({ params }: { params: URLSearchParams }) {
  const { data, failed } = useStudy();
  const today = useToday();
  if (!data) return <div className="skeleton h-64 rounded-[26px]" aria-busy="true" />;

  const m = /^w(\d+)-(.+)$/.exec(params.get('topic') ?? '');
  const week = m && data.plan.files[Number(m[1])];
  const topic = week && week.topics.find((t) => t.id === m[2]);
  if (week && topic) return <TopicPage key={topicKey(week.week, topic.id)} data={data} week={week} topic={topic} part={(params.get('part') as TopicView) || 'learn'} />;

  const view = (params.get('view') as View) || 'now';
  const cur = currentWeek(data.plan, today);
  return (
    <div className="space-y-5">
      <Chips
        size="sm"
        label={<span className="sr-only">Weekly study sections</span>}
        value={view}
        onChange={(v: View | null) => go({ view: v ?? view })}
        options={[
          { value: 'now', label: 'Study now' },
          { value: 'deep', label: 'Deep dive' },
          { value: 'topics', label: 'Topics' },
          { value: 'sources', label: 'My sources' },
          { value: 'folder', label: 'Folder' },
          { value: 'progress', label: 'Progress' },
        ]}
      />
      {failed && <p className="rounded-2xl bg-clay-soft px-4 py-3 text-[15px]">The built-in week files did not load. Reload the page, or add a week file in Folder.</p>}
      {view === 'deep' ? (
        <DeepDivePage plan={data.plan} dives={data.dives} today={today} pick={params.get('pick')} />
      ) : view === 'folder' ? (
        <Folder data={data} />
      ) : view === 'progress' ? (
        <Progress data={data} today={today} />
      ) : view === 'sources' ? (
        <Sources data={data} today={today} />
      ) : !cur ? (
        <Card>
          <EmptyState icon={<BookOpen className="size-5" />} title="No study week yet" action={<AddWeek />}>
            Add a week file to see what to study and where.
          </EmptyState>
        </Card>
      ) : view === 'topics' ? (
        <Topics data={data} week={cur} />
      ) : (
        <StudyNow data={data} week={cur} today={today} />
      )}
    </div>
  );
}

// ───────────────────────────── Study now ─────────────────────────────

const PREFS = 'study-prefs';

function StudyNow({ data, week, today }: { data: Data; week: StudyWeek; today: string }) {
  const { value: prefs, setValue: setPrefs } = useDraftState(PREFS, () => ({ min: 10, desk: false }));
  const [way, setWay] = useState('Any way');
  const next = nextStep(week, data, prefs.min, today);
  const open = openTopics(week, data, today);
  const ways = [...new Set(week.topics.flatMap((t) => t.learn.map((l) => l.way || l.tool)))];
  const own = (t: StudyTopic) => data.sources.filter((s) => s.week === week.week && (!s.topic || s.topic === t.title));
  const pool = way === 'Any way' ? open.slice(0, 1) : open;
  const options = pool.flatMap((t) => [
    ...t.learn.map((l, i) => ({ t, i, l })).filter(({ l }) => l.min <= prefs.min && (prefs.desk || l.where !== 'Desk') && (way === 'Any way' || (l.way || l.tool) === way)),
  ]);
  const mine = way === 'Any way' || way === 'My sources' ? pool.flatMap((t) => own(t).map((s) => ({ t, s }))) : [];
  const pct = weekProgress(week, data);
  const target = weekTarget(week, today);

  return (
    <>
      <Card className="bg-sage-softer border-sage/20">
        <p className="text-[14px] text-ink-2 mb-1">
          {week.label}
          {today < week.start && `. Starts ${formatShortDate(week.start)}, and you can begin early.`}
        </p>
        <h2 className="font-serif text-[28px] leading-tight mb-4">What do you have time for?</h2>
        <div className="flex flex-wrap gap-2 mb-5">
          <Chips label={<span className="sr-only">Minutes available</span>} value={String(prefs.min)} onChange={(v) => v && setPrefs((p) => ({ ...p, min: Number(v) }))} options={TIMES.map((n) => ({ value: String(n), label: `${n} min` }))} />
          <button
            type="button"
            aria-pressed={prefs.desk}
            onClick={() => setPrefs((p) => ({ ...p, desk: !p.desk }))}
            className={cn('inline-flex items-center gap-1.5 rounded-full border min-h-11 px-4 py-2 text-[15px]', prefs.desk ? 'bg-sage-soft border-sage font-medium' : 'bg-surface border-line text-ink-2')}
          >
            {prefs.desk && <Check aria-hidden className="size-4 text-sage-strong" strokeWidth={2.5} />} I’m at a desk
          </button>
        </div>
        {next ? (
          <Row testid="study-next" kicker={`${next.minutes} min · ${next.topic.subject}`} title={next.topic.title} text={next.text} onClick={() => openTopic(week.week, next.topic, next.view)} />
        ) : (
          <p className="text-ink-2">This week is covered. Retake a test from Folder whenever you want to refresh it.</p>
        )}
      </Card>
      <DeepInvite pick={next ? topicKey(week.week, next.topic.id) : undefined} />

      {open.length > 0 && (
        <section className="space-y-4" aria-label="Other ways to study">
          <H>Or study it another way</H>
          <Chips size="sm" label={<span className="sr-only">Way to study</span>} value={way} onChange={(v) => setWay(v ?? 'Any way')} options={['Any way', ...ways, 'My sources'].map((w) => ({ value: w, label: w }))} />
          <div className="grid gap-3 sm:grid-cols-2">
            {options.map(({ t, i, l }) => (
              <Row key={t.id + i} kicker={`${l.min} min · ${l.way || l.tool} · ${l.where}`} title={l.tool} text={l.do} foot={t.title} onClick={() => go({ topic: topicKey(week.week, t.id), part: 'learn', at: String(i) })} />
            ))}
            {mine.map(({ t, s }) => (
              <Row key={t.id + s.id} kicker="My sources" title={s.title} text="Study it, close it, then say what you remember." foot={t.title} onClick={() => go({ topic: topicKey(week.week, t.id), part: 'learn', at: 'mine' })} />
            ))}
          </div>
          {!options.length && !mine.length && (
            <p className="text-ink-2 text-[15px]">
              {way === 'My sources' ? 'No sources added for this week yet. Add one in My sources.' : `Nothing here fits ${prefs.min} minutes${prefs.desk ? '' : ' away from a desk'}. Try more time or another way.`}
            </p>
          )}
          <OwnWay topic={open[0]} minutes={prefs.min} />
        </section>
      )}

      <Card>
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <H>{pct}% of this week covered</H>
          <span className="text-[14px] text-ink-3">Suggested by today: {target}%</span>
        </div>
        <Bar value={pct} target={target} label="This week" />
      </Card>
    </>
  );
}

/** The way in to a longer session, or back to one that is open. */
function DeepInvite({ pick }: { pick?: string }) {
  const open = readDraft<ActiveDive>(DEEP_KEY);
  return open ? (
    <Row kicker="Deep dive in progress" title={open.dive.title} text="Pick up where you left off." onClick={() => openDeep()} testid="deep-invite" />
  ) : (
    <Row kicker="2 hours or more" title="Have a longer stretch?" text="Take one topic further in bursts of 30 or 45 minutes, with readings, scenarios and something to write." onClick={() => openDeep(pick)} testid="deep-invite" />
  );
}

function OwnWay({ topic, minutes }: { topic: StudyTopic; minutes: number }) {
  const [idea, setIdea] = useState('');
  return (
    <Collapsible title="Have another way in mind?" subtitle="A walk, a debate, a board game: anything">
      <TextField label="How do you want to study?" value={idea} onChange={setIdea} />
      <p className="text-[14px] text-ink-2">
        Copy a request for a {minutes}-minute plan on “{topic.title}”, then paste it into Claude or any AI tool.
      </p>
      <div className="flex flex-wrap gap-2">
        <CopyButton text={planPrompt(topic, idea, minutes)}>Copy the request</CopyButton>
        <OutLink href="https://claude.ai/new">Open Claude</OutLink>
      </div>
    </Collapsible>
  );
}

/** Small card for the Today page. */
export function StudyNextCard() {
  const { data } = useStudy();
  const today = useToday();
  const week = data && currentWeek(data.plan, today);
  const next = week && nextStep(week, data, 10, today);
  const open = readDraft<ActiveDive>(DEEP_KEY);
  if (open) return <Row kicker="Deep dive in progress" title={open.dive.title} text="Pick up where you left off." onClick={() => openDeep()} testid="today-deep" />;
  if (!week || !next) return null;
  return (
    <button onClick={() => openTopic(week.week, next.topic, next.view)} data-testid="today-study" className="lift w-full text-left rounded-[24px] bg-surface border border-line/60 shadow-soft p-4 sm:p-5 flex items-center gap-4 hover:border-sage/40">
      <span className="size-10 shrink-0 rounded-2xl bg-sage-softer grid place-items-center text-sage-strong" aria-hidden>
        <BookOpen className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] text-ink-3">Study next · {next.minutes} min</span>
        <span className="block font-medium text-[16px] leading-snug">{next.topic.title}</span>
        <span className="block text-[14px] text-ink-2">{next.text}</span>
      </span>
      <ArrowRight className="size-5 text-ink-3 shrink-0" aria-hidden />
    </button>
  );
}

// ───────────────────────────── Topics ─────────────────────────────

function Topics({ data, week }: { data: Data; week: StudyWeek }) {
  return (
    <>
      <div>
        <H>{week.label}</H>
        <p className="text-ink-2 mt-1">{week.theme}. Take the topics in any order.</p>
      </div>
      {(['academic', 'independent'] as const).map((stream) => (
        <section key={stream} className="space-y-3">
          <h3 className="font-serif text-[20px]">{stream === 'academic' ? 'Academic' : 'Independent'}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {week.topics
              .filter((t) => t.stream === stream)
              .map((t) => {
                const p = topicProgress(week.week, t, data);
                return (
                  <button key={t.id} onClick={() => openTopic(week.week, t)} className="lift text-left rounded-[24px] bg-surface border border-line/60 shadow-soft p-4 sm:p-5 hover:border-sage/40">
                    <span className="flex flex-wrap items-center gap-2 mb-1.5">
                      <Pill tone={stream === 'academic' ? 'sage' : 'clay'}>{t.subject}</Pill>
                      <span className="text-[13px] text-ink-3">{formatShortDate(t.day)}</span>
                    </span>
                    <span className="block font-serif text-[20px] leading-snug mb-3">{t.title}</span>
                    <Bar value={p.pct} label={t.title} />
                    <span className="block text-[13px] text-ink-3 mt-2">
                      {p.steps} of {t.steps.length} lessons · {p.best === null ? 'no test yet' : `best test ${Math.round(p.best * 100)}%`} · {p.notes} {p.notes === 1 ? 'note' : 'notes'}
                    </span>
                  </button>
                );
              })}
          </div>
        </section>
      ))}
    </>
  );
}

// ───────────────────────────── One topic ─────────────────────────────

function TopicPage({ data, week, topic, part }: { data: Data; week: StudyWeek; topic: StudyTopic; part: TopicView }) {
  const k = topicKey(week.week, topic.id);
  const p = topicProgress(week.week, topic, data);
  const sources = data.sources.filter((s) => s.week === week.week && (!s.topic || s.topic === topic.title));
  const saved = data.notes.filter((n) => n.topicKey === k);
  const tests = data.quizzes.filter((q) => q.topicKey === k);
  const dives = data.dives.filter((d) => d.topicKey === k && d.finished);
  return (
    <div className="space-y-5">
      <Button variant="ghost" size="sm" onClick={() => go({ view: 'topics' })}>
        <ArrowLeft className="size-4" /> All topics
      </Button>
      <header>
        <p className="text-[14px] text-ink-3">
          {topic.subject} · {week.label}
        </p>
        <h2 className="font-serif text-[30px] leading-tight mt-1">{topic.title}</h2>
        <p className="text-ink-2 mt-2 mb-4 max-w-2xl">{topic.goal}</p>
        <Bar value={p.pct} label="This topic" />
        <Button variant="secondary" size="sm" className="mt-4" onClick={() => openDeep(k)}>
          <Timer className="size-4" /> Deep dive on this
        </Button>
      </header>
      <Chips
        size="sm"
        label={<span className="sr-only">Topic sections</span>}
        value={part}
        onChange={(v: TopicView | null) => go({ topic: k, part: v ?? part })}
        options={[
          { value: 'learn', label: 'Learn' },
          { value: 'test', label: 'Test' },
          { value: 'notes', label: 'Notes' },
          { value: 'saved', label: `Saved work (${tests.length + saved.length + dives.length})` },
        ]}
      />
      {part === 'test' ? (
        <Quiz k={k} week={week.week} topic={topic} best={p.best} />
      ) : part === 'notes' ? (
        <Notes k={k} week={week.week} topic={topic} sources={sources} latest={saved[0]} />
      ) : part === 'saved' ? (
        <div className="space-y-4">
          {!tests.length && !saved.length && !dives.length && <p className="text-ink-2">Your tests, notes and deep dives for this topic will collect here. Other topics never replace them.</p>}
          {dives.map((d) => (
            <DiveCard key={d.id} dive={d} plan={data.plan} />
          ))}
          {tests.map((q) => (
            <Collapsible key={q.id} title={`Test: ${q.score} of ${q.total}`} subtitle={formatShortDate(q.localDate)}>
              <ol className="space-y-3 list-decimal pl-5 text-[15px]">
                {topic.questions.map((x, i) => (
                  <li key={i}>
                    {x.q}
                    <span className="block text-ink-2 mt-0.5">
                      {q.answers[i] === x.answer ? 'Right: ' : 'You chose: '}
                      {x.options[q.answers[i]]}
                      {q.answers[i] !== x.answer && `. Best answer: ${x.options[x.answer]}`}
                    </span>
                  </li>
                ))}
              </ol>
            </Collapsible>
          ))}
          {saved.map((n) => (
            <NoteCard key={n.id} note={n} topic={topic} sources={sources} />
          ))}
        </div>
      ) : (
        <Learn k={k} week={week.week} topic={topic} done={data.steps.find((s) => s.id === k)?.done ?? []} sources={sources} />
      )}
    </div>
  );
}

function Learn({ k, week, topic, done, sources }: { k: string; week: number; topic: StudyTopic; done: boolean[]; sources: StudySource[] }) {
  const at = new URLSearchParams(window.location.hash.split('?')[1]).get('at');
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (at === null) return;
    const el = wrap.current?.querySelector<HTMLElement>(`[data-at="${CSS.escape(at)}"]`);
    el?.scrollIntoView({ block: 'center' });
    el?.focus({ preventScroll: true });
  }, [at]);

  // Tick at once, then save, so the box never flickers while storage catches up.
  const [ticked, setTicked] = useState(done);
  const saved = done.join();
  useEffect(() => setTicked(done), [saved]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (i: number) => {
    setTicked((d) => topic.steps.map((_, n) => (n === i ? !d[n] : !!d[n])));
    return db.transaction('rw', db.studySteps, async () => {
      const cur = await db.studySteps.get(k);
      const next = topic.steps.map((_, n) => (n === i ? !cur?.done[n] : !!cur?.done[n]));
      await saveRecord(db.studySteps, { id: k, createdAt: cur?.createdAt, week, done: next });
    });
  };
  const startTimer = (tool: string, min: number) => {
    if (readDraft(ACTIVE_SESSION_KEY)) toast('Finish the session you have open first');
    else writeDraft(ACTIVE_SESSION_KEY, { form: { ...emptyLearning(), category: topic.stream, subject: topic.subject, topic: topic.title, question: topic.goal, resource: tool, plannedMinutes: min }, stage: 'setup', runningSince: null, accumulatedMs: 0 });
    navigate('/learn?tab=session');
  };

  return (
    <div ref={wrap} className="space-y-6">
      <section className="space-y-3">
        <H>Lessons, in order</H>
        {topic.steps.map((s, i) => (
          <Card key={i} as="article">
            <h3 className="font-serif text-[20px] mb-1.5">
              {i + 1}. {s.title}
            </h3>
            <p className="text-ink-2 leading-relaxed">{s.text}</p>
            {s.task && (
              <p className="mt-2">
                <span className="font-medium">Try it:</span> {s.task}
              </p>
            )}
            <label className="mt-3 min-h-11 flex items-center gap-3 text-[15px] font-medium cursor-pointer">
              <input type="checkbox" checked={!!ticked[i]} onChange={() => void toggle(i)} className="size-5 accent-[var(--sage-strong)]" /> I can do this
            </label>
          </Card>
        ))}
      </section>
      <section className="space-y-3">
        <H>Best ways to learn it</H>
        <div className="grid gap-3 sm:grid-cols-2">
          {topic.learn.map((l, i) => (
            <div key={i} data-at={i} tabIndex={-1} className="rounded-[24px] bg-surface border border-line/60 shadow-soft p-4 sm:p-5">
              <p className="text-[13px] text-ink-3">
                {l.way || l.tool} · {l.min} min · {l.where}
              </p>
              <h3 className="font-serif text-[19px] leading-snug mt-0.5">{l.tool}</h3>
              <p className="text-[15px] text-ink-2 mt-1 mb-3">{l.do}</p>
              {l.prompt && <p className="text-[14px] rounded-2xl bg-surface-2/70 p-3 mb-3 select-all">{l.prompt}</p>}
              <div className="flex flex-wrap gap-2">
                {isHttps(l.url) && <OutLink href={l.url}>Open</OutLink>}
                {l.prompt && <CopyButton text={l.prompt}>Copy prompt</CopyButton>}
                <Button variant="ghost" size="sm" onClick={() => startTimer(l.tool, l.min)}>
                  <Timer className="size-4" /> Time it
                </Button>
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className="space-y-3" data-at="mine" tabIndex={-1}>
        <H>My sources</H>
        {sources.map((s) => (
          <SourceCard key={s.id} s={s} />
        ))}
        <AddSource week={week} topic={topic.title} />
      </section>
      <Button size="lg" onClick={() => go({ topic: k, part: 'test' })}>
        Test yourself
      </Button>
    </div>
  );
}

// ───────────────────────────── Test ─────────────────────────────

interface Run {
  seed: string;
  answers: number[];
  shown: boolean; // the explanation for the last answer is on screen
}

function Quiz({ k, week, topic, best }: { k: string; week: number; topic: StudyTopic; best: number | null }) {
  const { value: run, setValue: setRun } = useDraftState<Run | null>(`study-quiz:${k}`, () => null);
  const total = topic.questions.length;
  const heading = useRef<HTMLHeadingElement>(null);
  const right = run ? run.answers.filter((a, i) => a === topic.questions[i]?.answer).length : 0;
  const start = () => setRun({ seed: newId(), answers: [], shown: false });
  const count = run?.answers.length ?? 0;
  useEffect(() => {
    if (run && !run.shown && count > 0) heading.current?.focus();
  }, [run?.shown, count]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!run)
    return (
      <Card>
        <H>{best === null ? `${total} questions that build on each other` : `Your best so far is ${Math.round(best * 100)}%`}</H>
        <p className="text-ink-2 mt-2 mb-5">They start with recall and end with real situations. You see why after each answer. Aim for {PASS * 100}%.</p>
        <Button size="lg" onClick={start}>
          {best === null ? 'Start the test' : 'Take it again'}
        </Button>
      </Card>
    );

  if (count >= total && !run.shown) {
    const missed = [...new Set(topic.questions.filter((q, i) => run.answers[i] !== q.answer).map((q) => q.step))].sort();
    return (
      <Card>
        <p className="font-serif text-[44px] leading-none tabular-nums" data-testid="quiz-score">
          {right} of {total}
        </p>
        <h2 ref={heading} tabIndex={-1} className="font-serif text-[24px] mt-3 focus:outline-none">
          {right / total >= PASS ? 'You understand this well' : 'You have found what to work on'}
        </h2>
        <p className="text-ink-2 mt-2 mb-5">
          {missed.length ? `Go back to ${missed.map((s) => `lesson ${s}, “${topic.steps[s - 1]?.title ?? ''}”`).join(', and ')}.` : 'Every answer was right. Now explain it in your own words.'} This score is saved.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => (setRun(null), go({ topic: k, part: 'notes' }))}>Write notes</Button>
          <Button variant="secondary" onClick={start}>
            Take it again
          </Button>
        </div>
      </Card>
    );
  }

  const i = run.shown ? count - 1 : count;
  const q = topic.questions[i];
  const chosen = run.shown ? run.answers[i] : null;
  const next = async () => {
    if (count >= total)
      await saveRecord(db.studyQuizzes, { id: `${k}-${run.seed}`, topicKey: k, week, localDate: toLocalDate(), score: right, total, answers: run.answers });
    setRun({ ...run, shown: false });
  };
  return (
    <Card data-testid="quiz">
      <div className="flex justify-between text-[14px] text-ink-3 mb-3">
        <span>
          {q.level} · question {i + 1} of {total}
        </span>
        <span>{right} right so far</span>
      </div>
      <Bar value={Math.round((count / total) * 100)} label="Test progress" />
      <h2 ref={heading} tabIndex={-1} className="font-serif text-[23px] leading-snug mt-5 mb-4 focus:outline-none">
        {q.q}
      </h2>
      <div className="space-y-2">
        {optionOrder(q.options.length, run.seed + i).map((o) => (
          <button
            key={o}
            data-option={o}
            disabled={run.shown}
            onClick={() => setRun({ ...run, answers: [...run.answers, o], shown: true })}
            className={cn(
              'w-full min-h-12 text-left rounded-2xl border px-4 py-3 text-[15.5px] flex items-start gap-3',
              !run.shown && 'bg-surface border-line hover:border-sage',
              run.shown && o === q.answer && 'bg-sage-soft border-sage',
              run.shown && o === chosen && o !== q.answer && 'bg-clay-soft border-clay',
              run.shown && o !== chosen && o !== q.answer && 'border-line text-ink-3',
            )}
          >
            <span className="flex-1">{q.options[o]}</span>
            {run.shown && o === q.answer && (
              <span className="inline-flex items-center gap-1 text-[13px] font-medium shrink-0">
                <Check className="size-4" aria-hidden /> Best answer
              </span>
            )}
            {run.shown && o === chosen && o !== q.answer && <span className="text-[13px] font-medium shrink-0">Your answer</span>}
          </button>
        ))}
      </div>
      {run.shown && (
        <div role="status" className="mt-5">
          <p className="font-serif text-[20px]">{chosen === q.answer ? 'Right' : 'Not quite'}</p>
          <p className="text-ink-2 mt-1 mb-4">{q.why}</p>
          <Button onClick={() => void next()} autoFocus>
            {count < total ? 'Next question' : 'See my score'}
          </Button>
        </div>
      )}
    </Card>
  );
}

// ───────────────────────────── Notes ─────────────────────────────

/** Shrinks a photo so handwriting stays readable but storage does not fill up. */
async function readPhoto(file: File): Promise<string> {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const s = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * s);
  c.height = Math.round(img.height * s);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return c.toDataURL('image/jpeg', 0.8);
}

const MAX_PHOTOS = 6;

function Notes({ k, week, topic, sources, latest }: { k: string; week: number; topic: StudyTopic; sources: StudySource[]; latest?: StudyNote }) {
  const { value: text, setValue: setText, clear } = useDraftState(`study-note:${k}`, () => '');
  const [photos, setPhotos] = useState<string[]>([]);
  const [error, setError] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const add = async (list: FileList | null) => {
    setError('');
    const out: string[] = [];
    for (const f of Array.from(list ?? [])) {
      if (photos.length + out.length >= MAX_PHOTOS) {
        setError(`${MAX_PHOTOS} photos at a time. Save these, then add more.`);
        break;
      }
      try {
        out.push(await readPhoto(f));
      } catch {
        setError('One photo could not be opened. Use a JPEG or PNG.');
      }
    }
    setPhotos((p) => [...p, ...out]);
    if (file.current) file.current.value = '';
  };
  const save = async () => {
    if (!text.trim() && !photos.length) return setError('Type something or add a photo first.');
    try {
      await saveRecord(db.studyNotes, { topicKey: k, week, localDate: toLocalDate(), text: text.trim(), photos, check: null });
    } catch {
      return setError('Your notes did not save. They are still here, so try again. If storage is full, remove old photos.');
    }
    setText('');
    clear();
    setPhotos([]);
    setError('');
    toast('Notes saved');
  };

  return (
    <div className="space-y-5">
      <Card>
        <H>Explain it from memory</H>
        <p className="text-ink-2 mt-1.5 mb-4">Close the lesson first. Type your notes, or add photos of your handwriting. Your original is always kept.</p>
        <TextArea value={text} onChange={(e) => setText(e.target.value)} rows={7} aria-label={`Notes on ${topic.title}`} placeholder="In my own words…" />
        {photos.length > 0 && (
          <ul className="flex flex-wrap gap-3 mt-3">
            {photos.map((src, i) => (
              <li key={i} className="relative">
                <img src={src} alt={`Photo ${i + 1} of your notes`} className="h-28 rounded-2xl object-cover" />
                <button onClick={() => setPhotos(photos.filter((_, n) => n !== i))} aria-label={`Remove photo ${i + 1}`} className="absolute -top-2 -right-2 size-9 grid place-items-center rounded-full bg-surface border border-line">
                  <X className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <input ref={file} type="file" accept="image/*" multiple className="sr-only" aria-label="Choose photos of your notes" data-testid="note-photos" onChange={(e) => void add(e.target.files)} />
        <div className="flex flex-wrap gap-2 mt-4">
          <Button onClick={() => void save()}>Save notes</Button>
          <Button variant="secondary" onClick={() => file.current?.click()}>
            <Camera className="size-4" /> Add photos
          </Button>
        </div>
        {error && (
          <p role="alert" className="mt-3 text-[15px]">
            {error}
          </p>
        )}
      </Card>
      {latest && (
        <section className="space-y-3">
          <H>Latest notes</H>
          <NoteCard key={latest.id} note={latest} topic={topic} sources={sources} />
        </section>
      )}
    </div>
  );
}

function NoteCard({ note, topic, sources }: { note: StudyNote; topic: StudyTopic; sources: StudySource[] }) {
  const [mode, setMode] = useState<'self' | 'claude' | null>(null);
  const c = note.check;
  const store = async (check: NoteCheck) => {
    await patchRecord(db.studyNotes, note.id, { check });
    setMode(null);
    toast('Check saved');
  };
  return (
    <Card as="article" data-testid="note">
      <div className="flex flex-wrap justify-between gap-2 text-[14px] text-ink-3 mb-3">
        <span>{formatShortDate(note.localDate)}</span>
        <span>{!c ? 'Not checked yet' : `Checked ${c.by === 'self' ? 'by you' : 'with Claude'}${c.score === null ? '' : ` · ${c.score}%`}`}</span>
      </div>
      {note.text && <p className="whitespace-pre-wrap break-words">{note.text}</p>}
      {note.photos.length > 0 && (
        <div className="flex flex-wrap gap-3 mt-3">
          {note.photos.map((src, i) => (
            <a key={i} href={src} download={`${note.topicKey}-page-${i + 1}.jpg`} title="Download this photo">
              <img src={src} alt={`Page ${i + 1} of your handwritten notes`} className="h-32 rounded-2xl object-cover" />
            </a>
          ))}
        </div>
      )}
      {c && <CheckResult c={c} />}
      <div className="flex flex-wrap gap-2 mt-4">
        <Button size="sm" variant={mode === 'claude' ? 'secondary' : 'quiet'} onClick={() => setMode(mode === 'claude' ? null : 'claude')} aria-expanded={mode === 'claude'}>
          Check with Claude
        </Button>
        <Button size="sm" variant={mode === 'self' ? 'secondary' : 'quiet'} onClick={() => setMode(mode === 'self' ? null : 'self')} aria-expanded={mode === 'self'}>
          Check it myself
        </Button>
        <ConfirmButton onConfirm={() => void db.studyNotes.delete(note.id)} confirmText="Delete for good?">
          <Trash2 className="size-4" /> Delete
        </ConfirmButton>
      </div>
      {mode === 'claude' && <ClaudeCheck prompt={checkPrompt(topic, note, sources)} holds="these notes, this topic’s facts and your pasted sources" photos={note.photos.length > 0} onSave={store} />}
      {mode === 'self' && <SelfCheck topic={topic} onSave={store} />}
    </Card>
  );
}

function SelfCheck({ topic, onSave }: { topic: StudyTopic; onSave: (c: NoteCheck) => Promise<void> }) {
  const [on, setOn] = useState<boolean[]>(() => topic.facts.map(() => false));
  return (
    <div className="mt-4 rounded-2xl bg-surface-2/60 p-4 space-y-3">
      <p className="font-medium">Tick each fact your notes explain correctly.</p>
      <ul className="space-y-2">
        {topic.facts.map((f, i) => (
          <li key={i}>
            <label className="flex items-start gap-3 text-[15px] min-h-11 cursor-pointer">
              <input type="checkbox" checked={on[i]} onChange={() => setOn(on.map((x, n) => (n === i ? !x : x)))} className="size-5 mt-0.5 shrink-0 accent-[var(--sage-strong)]" />
              {f}
            </label>
          </li>
        ))}
      </ul>
      <p className="text-[14px] text-ink-2 flex flex-wrap gap-x-3 gap-y-1">
        Sources:
        {topic.sources.filter((s) => isHttps(s.url)).map((s) => (
          <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            {s.name}
          </a>
        ))}
      </p>
      <Button onClick={() => void onSave(selfCheck(topic, on))}>Save my check</Button>
    </div>
  );
}

// ───────────────────────────── My sources ─────────────────────────────

function SourceCard({ s }: { s: StudySource }) {
  return (
    <Card as="article" className="!p-4">
      <p className="text-[13px] text-ink-3">{s.topic || 'Any topic that week'}</p>
      <h3 className="font-serif text-[19px] leading-snug break-words">{s.title}</h3>
      {s.text && (
        <div className="mt-3">
          <Collapsible title="Read the text">
            <p className="whitespace-pre-wrap break-words text-[15px]">{s.text}</p>
          </Collapsible>
        </div>
      )}
      <div className="flex flex-wrap gap-2 mt-3">
        {isHttps(s.url) && <OutLink href={s.url}>Open the link</OutLink>}
        <ConfirmButton onConfirm={() => void db.studySources.delete(s.id)} confirmText="Delete for good?">
          <Trash2 className="size-4" /> Delete
        </ConfirmButton>
      </div>
    </Card>
  );
}

function AddSource({ week, topic }: { week: number; topic: string }) {
  const { value: f, setValue: setF, clear } = useDraftState(`study-source:${week}:${topic}`, () => ({ title: '', url: '', text: '' }));
  const [error, setError] = useState('');
  const save = async () => {
    const url = f.url.trim();
    const text = f.text.trim();
    if (!url && !text) return setError('Add a link or some text first.');
    if (url && !isHttps(url)) return setError('Start the link with https://');
    await saveRecord(db.studySources, { week, topic, title: f.title.trim() || url || text.slice(0, 60), url, text });
    setF({ title: '', url: '', text: '' });
    clear();
    setError('');
    toast('Source saved');
  };
  return (
    <Collapsible title="Add a source" subtitle="Lecture notes, an article, a chapter or a link">
      <TextField label="Name" value={f.title} onChange={(title) => setF({ ...f, title })} />
      <TextField label="Link" optional value={f.url} onChange={(url) => setF({ ...f, url })} placeholder="https://" />
      <TextField multiline rows={5} label="Paste the text" optional value={f.text} onChange={(text) => setF({ ...f, text })} />
      {error && <p role="alert">{error}</p>}
      <Button onClick={() => void save()}>Save source</Button>
    </Collapsible>
  );
}

function Sources({ data, today }: { data: Data; today: string }) {
  const { weeks } = data.plan;
  const [week, setWeek] = useState(() => (weeks.find((w) => w.end >= today) ?? weeks[weeks.length - 1])?.week ?? 1);
  const [topic, setTopic] = useState('');
  const w = weeks.find((x) => x.week === week);
  const sel = 'w-full h-12 rounded-2xl bg-surface-2/70 px-4 text-ink border border-transparent';
  return (
    <>
      <div>
        <H>My sources</H>
        <p className="text-ink-2 mt-1">Keep your own lecture notes and links beside each topic. Pasted text is added when you check notes with Claude.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1.5 text-[15px] font-medium">
          Week
          <select className={sel} value={week} onChange={(e) => (setWeek(Number(e.target.value)), setTopic(''))}>
            {weeks.map((x) => (
              <option key={x.week} value={x.week}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5 text-[15px] font-medium">
          Topic
          <select className={sel} value={topic} onChange={(e) => setTopic(e.target.value)}>
            <option value="">Any topic that week</option>
            {w?.topics.map((t) => (
              <option key={t.title}>{t.title}</option>
            ))}
          </select>
        </label>
      </div>
      <AddSource key={week + topic} week={week} topic={topic} />
      {data.sources.filter((s) => s.week === week).map((s) => (
        <SourceCard key={s.id} s={s} />
      ))}
    </>
  );
}

// ───────────────────────────── Folder ─────────────────────────────

function AddWeek() {
  const ref = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const add = async (f?: File) => {
    if (!f) return;
    try {
      let raw: unknown;
      try {
        raw = JSON.parse(await f.text());
      } catch {
        throw new Error('This file could not be read. Choose the .json week file.');
      }
      const w = validateWeek(raw);
      const id = topicKey(w.week, 'file');
      const old = await db.studyWeeks.get(id);
      await saveRecord(db.studyWeeks, { id, createdAt: old?.createdAt, week: w.week, data: w });
      setError('');
      toast(`${w.label} added`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      if (ref.current) ref.current.value = '';
    }
  };
  return (
    <div>
      <input ref={ref} type="file" accept="application/json,.json" className="sr-only" aria-label="Choose a week file" data-testid="week-file" onChange={(e) => void add(e.target.files?.[0])} />
      <Button size="sm" onClick={() => ref.current?.click()}>
        <FileUp className="size-4" /> Add a week file
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-[15px]">
          {error}
        </p>
      )}
    </div>
  );
}

const deepTime = (dives: DeepDive[]) => {
  const min = dives.reduce((n, d) => n + focusMinutes(d), 0);
  return min > 0 ? ` · ${hours(min)} deep` : '';
};

function Folder({ data }: { data: Data }) {
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <H>Your study folder</H>
          <p className="text-ink-2 mt-1">One file for each week, with everything you did in it.</p>
        </div>
        <AddWeek />
      </div>
      <div className="space-y-3">
        {data.plan.weeks.map((p) => {
          const w = data.plan.files[p.week];
          if (!w)
            return (
              <Collapsible key={p.week} title={p.label} subtitle="Planned">
                <ul className="list-disc pl-5 text-[15px] text-ink-2 space-y-1">
                  {p.topics.map((t) => (
                    <li key={t.title}>
                      {t.subject}: {t.title}
                    </li>
                  ))}
                </ul>
              </Collapsible>
            );
          return (
            <Collapsible key={`${p.week}-file`} title={w.label} subtitle={`${weekProgress(w, data)}% covered`} defaultOpen>
              <ul className="divide-y divide-line/70">
                {w.topics.map((t) => {
                  const x = topicProgress(w.week, t, data);
                  return (
                    <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                      <span className="min-w-0">
                        <span className="block text-[15.5px]">{t.title}</span>
                        <span className="block text-[13px] text-ink-3">
                          {t.subject} · {x.tests} {x.tests === 1 ? 'test' : 'tests'} · {x.notes} {x.notes === 1 ? 'note' : 'notes'}
                          {deepTime(data.dives.filter((d) => d.topicKey === topicKey(w.week, t.id)))}
                        </span>
                      </span>
                      <Button variant="secondary" size="sm" onClick={() => openTopic(w.week, t, 'saved')} aria-label={`Open saved work for ${t.title}`}>
                        <FolderOpen className="size-4" /> Open
                      </Button>
                    </li>
                  );
                })}
              </ul>
              <Button variant="ghost" size="sm" onClick={() => download(`${w.label.replace('–', '-')}.md`, weekMarkdown(w, data) + data.dives.filter((d) => d.week === w.week && d.finished).map((d) => '\n' + diveMarkdown(d)).join(''), 'text/markdown')}>
                <Download className="size-4" /> Download this week’s work
              </Button>
            </Collapsible>
          );
        })}
      </div>
    </>
  );
}

// ───────────────────────────── Progress ─────────────────────────────

function Progress({ data, today }: { data: Data; today: string }) {
  const all = planProgress(data.plan, data, today);
  const subjects = new Map<string, { n: number; sum: number }>();
  for (const p of data.plan.weeks) {
    const w = data.plan.files[p.week];
    for (const t of p.topics) {
      const x = subjects.get(t.subject) ?? { n: 0, sum: 0 };
      const full = w?.topics.find((y) => y.title === t.title);
      subjects.set(t.subject, { n: x.n + 1, sum: x.sum + (full ? topicProgress(p.week, full, data).pct : 0) });
    }
  }
  return (
    <>
      <Card>
        <H>
          {all.pct}% of {data.plan.weeks.length} weeks
        </H>
        <div className="my-4">
          <Bar value={Math.round(all.pct)} target={all.target} label="Whole plan" />
        </div>
        <p className="text-[15px] text-ink-2">The rose line shows where the plan suggests you could be today: {all.target}%. Lessons count for 30% of a topic, your best test for 40% and checked notes for 30%.</p>
      </Card>
      <Card>
        <H>Week by week</H>
        <ul className="space-y-4 mt-4">
          {data.plan.weeks.map((p) => {
            const w = data.plan.files[p.week];
            const pct = w ? weekProgress(w, data) : 0;
            return (
              <li key={p.week}>
                <div className="flex justify-between gap-3 text-[15px] mb-1.5">
                  <span>{p.label}</span>
                  <span className="text-ink-3">{w ? `${pct}%` : 'Planned'}</span>
                </div>
                <Bar value={pct} target={w ? weekTarget(w, today) : undefined} label={p.label} />
              </li>
            );
          })}
        </ul>
      </Card>
      <DeepProgress dives={data.dives} />
      <Card>
        <H>By subject</H>
        <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2 mt-4">
          {[...subjects].map(([s, x]) => (
            <li key={s}>
              <div className="flex justify-between gap-3 text-[15px] mb-1.5">
                <span>{s}</span>
                <span className="text-ink-3">
                  {Math.round(x.sum / x.n)}% of {x.n} {x.n === 1 ? 'topic' : 'topics'}
                </span>
              </div>
              <Bar value={Math.round(x.sum / x.n)} label={s} />
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

/** Depth is shown beside the weekly score and never changes it. */
function DeepProgress({ dives }: { dives: DeepDive[] }) {
  const byTopic = new Map<string, { min: number; dives: number; written: number }>();
  for (const d of dives) {
    const x = byTopic.get(d.title) ?? { min: 0, dives: 0, written: 0 };
    byTopic.set(d.title, { min: x.min + focusMinutes(d), dives: x.dives + 1, written: x.written + (d.draft.trim() ? 1 : 0) });
  }
  const rows = [...byTopic].sort((a, b) => b[1].min - a[1].min);
  const most = Math.max(1, ...rows.map(([, x]) => x.min));
  return (
    <Card>
      <H>Deep dives</H>
      {rows.length ? (
        <ul className="space-y-4 mt-4">
          {rows.map(([title, x]) => (
            <li key={title}>
              <div className="flex justify-between gap-3 text-[15px] mb-1.5">
                <span>{title}</span>
                <span className="text-ink-3 shrink-0">{hours(x.min)}</span>
              </div>
              <div className="h-2.5 rounded-full bg-sage-soft" aria-hidden>
                <span className="block h-full rounded-full bg-sage-strong" style={{ width: `${Math.round((x.min / most) * 100)}%` }} />
              </div>
              <p className="text-[13px] text-ink-3 mt-1">
                {x.dives} {x.dives === 1 ? 'dive' : 'dives'} · {x.written} written
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-ink-2 mt-1">Focused hours on the topics you major on will show here.</p>
      )}
    </Card>
  );
}
