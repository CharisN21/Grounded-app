import type { NoteCheck, PlannedWeek, StudyNote, StudyQuiz, StudySource, StudySteps, StudyTopic, StudyWeek } from './types';
import { isDeepGuide } from './deep';
import { isValidLocalDate, parseLocalDate, toLocalDate, type LocalDate } from './date';

export const PASS = 0.8;
export const TIMES = [5, 10, 15, 30];

export const topicKey = (week: number, id: string) => `w${String(week).padStart(2, '0')}-${id}`;
export const isHttps = (u: unknown): u is string => typeof u === 'string' && /^https:\/\/\S+$/.test(u);

// ───────────────────────────── week files ─────────────────────────────

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/** Checks a week file before it is used. Throws a readable error if something is wrong. */
export function validateWeek(raw: unknown): StudyWeek {
  const w = raw as StudyWeek;
  if (!w || typeof w !== 'object' || w.format !== 'grounded-study-week') throw new Error('This is not a Grounded week file.');
  if (w.version !== 1) throw new Error('This week file needs a newer version of Grounded.');
  if (!Number.isInteger(w.week) || w.week < 1 || !isValidLocalDate(w.start) || !isValidLocalDate(w.end) || w.end < w.start) throw new Error('This week file has a wrong week number or dates.');
  if (!isText(w.label) || !Array.isArray(w.topics) || !w.topics.length) throw new Error('This week file has no topics.');
  const ids = new Set<string>();
  for (const t of w.topics) {
    const name = isText(t?.title) ? t.title : 'A topic';
    const bad = (why: string) => new Error(`“${name}” ${why}.`);
    if (!isText(t?.id) || !isText(t.title) || !isText(t.subject) || !isValidLocalDate(t.day)) throw bad('is missing its name, subject or day');
    if (ids.has(t.id)) throw bad('appears twice');
    ids.add(t.id);
    if (t.stream !== 'academic' && t.stream !== 'independent') throw bad('has no stream');
    if (!Array.isArray(t.steps) || !t.steps.length || !t.steps.every((s) => isText(s?.title) && isText(s.text))) throw bad('has no lessons');
    if (!Array.isArray(t.learn) || !t.learn.every((l) => isText(l?.tool) && isText(l.do) && typeof l.min === 'number' && (l.url === undefined || isHttps(l.url)))) throw bad('has a study option that is not valid');
    if (!Array.isArray(t.facts) || !t.facts.every(isText)) throw bad('has no facts');
    if (!Array.isArray(t.sources) || !t.sources.every((s) => isText(s?.name) && isHttps(s.url))) throw bad('has a source without a safe link');
    if (!Array.isArray(t.questions) || !t.questions.length || !t.questions.every((q) => isText(q?.q) && Array.isArray(q.options) && q.options.length > 1 && q.options.every(isText) && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length && isText(q.why)))
      throw bad('has a question that is not valid');
    if (t.deep !== undefined && !isDeepGuide(t.deep)) throw bad('has a deep dive guide that is not valid');
  }
  return w;
}

export interface StudyPlan {
  weeks: PlannedWeek[];
  files: Record<number, StudyWeek>;
}

let bundled: Promise<StudyPlan> | null = null;

/** Reads weeks/plan.json and every week file it names. These ship with the app and work offline. */
export function loadBundledPlan(): Promise<StudyPlan> {
  bundled ??= (async () => {
    const get = async (u: string) => {
      const r = await fetch(u);
      if (!r.ok) throw new Error(u);
      return r.json();
    };
    const plan = (await get('./weeks/plan.json')) as { weeks: PlannedWeek[] };
    const files: Record<number, StudyWeek> = {};
    await Promise.all(
      plan.weeks.map(async (w) => {
        if (!w.file || !/^weeks\/[\w-]+\.json$/.test(w.file)) return;
        try {
          files[w.week] = validateWeek(await get('./' + w.file));
        } catch {
          /* a week that will not load simply stays "planned" */
        }
      }),
    );
    return { weeks: plan.weeks, files };
  })().catch((e) => {
    bundled = null;
    throw e;
  });
  return bundled;
}

/** Weeks the user added replace or extend the ones that ship with the app. */
export function mergePlan(plan: StudyPlan, added: StudyWeek[]): StudyPlan {
  const files = { ...plan.files };
  const weeks = [...plan.weeks];
  for (const w of added) {
    files[w.week] = w;
    const planned: PlannedWeek = { week: w.week, start: w.start, end: w.end, label: w.label, theme: w.theme, topics: w.topics.map(({ title, subject, stream }) => ({ title, subject, stream })) };
    const i = weeks.findIndex((x) => x.week === w.week);
    if (i >= 0) weeks[i] = planned;
    else weeks.push(planned);
  }
  return { weeks: weeks.sort((a, b) => a.week - b.week), files };
}

/** The latest week that has started and has a file, else the first one with a file. */
export function currentWeek(plan: StudyPlan, today: LocalDate = toLocalDate()): StudyWeek | null {
  const all = Object.values(plan.files).sort((a, b) => a.week - b.week);
  return all.filter((w) => w.start <= today).pop() ?? all[0] ?? null;
}

// ───────────────────────────── progress ─────────────────────────────

export interface StudyRecords {
  steps: StudySteps[];
  quizzes: StudyQuiz[];
  notes: StudyNote[];
}

export interface TopicProgress {
  steps: number;
  best: number | null; // 0–1
  tests: number;
  notes: number;
  checked: boolean;
  pct: number;
}

/** Lessons count 30%, the best test 40%, checked notes 30% (unchecked notes count half). */
export function topicProgress(week: number, t: StudyTopic, r: StudyRecords): TopicProgress {
  const k = topicKey(week, t.id);
  const done = r.steps.find((s) => s.id === k)?.done ?? [];
  const steps = t.steps.filter((_, i) => done[i]).length;
  const q = r.quizzes.filter((x) => x.topicKey === k);
  const best = q.length ? Math.max(...q.map((x) => x.score / x.total)) : null;
  const n = r.notes.filter((x) => x.topicKey === k);
  const checked = n.some((x) => x.check);
  return { steps, best, tests: q.length, notes: n.length, checked, pct: Math.round((steps / t.steps.length) * 30 + (best ?? 0) * 40 + (checked ? 30 : n.length ? 15 : 0)) };
}

export function weekProgress(w: StudyWeek, r: StudyRecords): number {
  return Math.round(w.topics.reduce((a, t) => a + topicProgress(w.week, t, r).pct, 0) / w.topics.length);
}

/** Share of the week the plan suggests by today. */
export function weekTarget(w: StudyWeek, today: LocalDate = toLocalDate()): number {
  return Math.round((w.topics.filter((t) => t.day <= today).length / w.topics.length) * 100);
}

export function planProgress(plan: StudyPlan, r: StudyRecords, today: LocalDate = toLocalDate()): { pct: number; target: number; topics: number } {
  const topics = plan.weeks.reduce((a, w) => a + w.topics.length, 0);
  if (!topics) return { pct: 0, target: 0, topics: 0 };
  let done = 0;
  let due = 0;
  for (const p of plan.weeks) {
    const w = plan.files[p.week];
    if (w) done += w.topics.reduce((a, t) => a + topicProgress(w.week, t, r).pct, 0);
    const days = Math.round((parseLocalDate(today).getTime() - parseLocalDate(p.start).getTime()) / 864e5) + 1;
    due += Math.max(0, Math.min(1, days / 7)) * p.topics.length;
  }
  return { pct: Math.round((done / topics) * 10) / 10, target: Math.round((due / topics) * 100), topics };
}

// ───────────────────────────── what to study now ─────────────────────────────

export type TopicView = 'learn' | 'test' | 'notes' | 'saved';
export interface NextStep {
  topic: StudyTopic;
  view: TopicView;
  minutes: number;
  text: string;
}

/** Today's topic first, then earlier ones from this week, then later ones. */
export function openTopics(w: StudyWeek, r: StudyRecords, today: LocalDate = toLocalDate()): StudyTopic[] {
  const rank = (t: StudyTopic) => (t.day === today ? 0 : t.day < today ? 1 : 2);
  return w.topics.filter((t) => topicProgress(w.week, t, r).pct < 90).sort((a, b) => rank(a) - rank(b) || a.day.localeCompare(b.day));
}

export function nextStep(w: StudyWeek, r: StudyRecords, minutes: number, today: LocalDate = toLocalDate()): NextStep | null {
  const topic = openTopics(w, r, today)[0];
  if (!topic) return null;
  const p = topicProgress(w.week, topic, r);
  const done = r.steps.find((s) => s.id === topicKey(w.week, topic.id))?.done ?? [];
  const i = topic.steps.findIndex((_, n) => !done[n]);
  if (i >= 0) return { topic, view: 'learn', minutes: 5, text: `Lesson: ${topic.steps[i].title}` };
  if (minutes < 10) return { topic, view: 'learn', minutes: 5, text: 'Say the lessons aloud from memory' };
  if (p.best === null) return { topic, view: 'test', minutes: 10, text: `Take the ${topic.questions.length}-question test` };
  if (p.best < PASS) return { topic, view: 'test', minutes: 10, text: `Retake the test. Your best so far is ${Math.round(p.best * 100)}%` };
  return { topic, view: 'notes', minutes: 10, text: 'Explain it from memory, then check your notes' };
}

/** Same order every time for one attempt, different between attempts. */
export function optionOrder(count: number, seed: string): number[] {
  const hash = (s: string) => {
    let x = 2166136261;
    for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619);
    x ^= x >>> 15;
    x = Math.imul(x, 2246822519);
    return (x ^ (x >>> 13)) >>> 0;
  };
  return Array.from({ length: count }, (_, i) => i).sort((a, b) => hash(seed + ':' + a) - hash(seed + ':' + b));
}

// ───────────────────────────── checking notes with Claude, by copy and paste ─────────────────────────────

/** Only study material goes in here. Nothing from Today or Reflect is ever included. */
export function checkPrompt(t: StudyTopic, note: Pick<StudyNote, 'text' | 'photos'>, sources: StudySource[]): string {
  const own = sources.filter((s) => s.text).map((s) => `${s.title}:\n${s.text}`).join('\n\n').slice(0, 12000);
  return [
    `Check my study notes on “${t.title}”. Be exact, kind and brief.`,
    `TRUSTED FACTS (the only basis for calling something wrong):\n${t.facts.map((f, i) => `${i + 1}. ${f}`).join('\n')}`,
    `LESSON:\n${t.steps.map((s) => `${s.title}: ${s.text}`).join('\n')}`,
    own && `MY OWN COURSE MATERIAL (supporting only; the trusted facts win):\n${own}`,
    note.photos.length > 0 && 'I am attaching photos of my handwritten notes. Read them first. Write [unclear] where you cannot read a word.',
    `MY NOTES:\n${note.text.trim() || '(see the photos)'}`,
    'Correct only what contradicts the facts or lesson, or wrong arithmetic. Keep my own wording in "corrected". Give a score from 0 to 100 for accuracy and coverage of the facts.',
    'Reply with only this JSON:\n{"score":0,"corrections":[{"wrote":"","fix":"","why":""}],"missing":[""],"corrected":"","next":"one harder question"}',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function planPrompt(t: StudyTopic, idea: string, minutes: number): string {
  return `Plan a ${minutes}-minute study session on “${t.title}”.\nGoal: ${t.goal}\nI want to study it this way: ${idea.trim() || 'surprise me with something active'}.\nFacts to rely on:\n${t.facts.map((f) => `- ${f}`).join('\n')}\nGive me 3 to 5 steps with minutes, then one question to check myself.`;
}

/** Reads Claude's reply. A plain-text reply is kept as it is, without a score. */
export function parseCheck(reply: string): NoteCheck {
  const text = reply.trim();
  if (!text) throw new Error('Paste Claude’s reply first.');
  const list = (v: unknown) => (Array.isArray(v) ? v.filter(isText).map((x) => x.trim()).slice(0, 20) : []);
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a >= 0 && b > a) {
    try {
      const j = JSON.parse(text.slice(a, b + 1)) as Record<string, unknown>;
      if ('corrected' in j || 'corrections' in j || 'score' in j) {
        const n = Number(j.score);
        const str = (v: unknown) => (typeof v === 'string' ? v : '');
        return {
          by: 'claude',
          score: j.score === undefined || !Number.isFinite(n) ? null : Math.max(0, Math.min(100, Math.round(n))),
          corrections: (Array.isArray(j.corrections) ? j.corrections : [])
            .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
            .map((c) => ({ wrote: str(c.wrote), fix: str(c.fix), why: str(c.why) }))
            .filter((c) => c.wrote || c.fix)
            .slice(0, 30),
          missing: list(j.missing),
          corrected: str(j.corrected),
          next: str(j.next),
        };
      }
    } catch {
      /* not JSON after all: keep the text */
    }
  }
  return { by: 'claude', score: null, corrections: [], missing: [], corrected: text, next: '' };
}

/** A check the user does alone: they tick the facts their notes already cover. */
export function selfCheck(t: StudyTopic, covered: boolean[]): NoteCheck {
  const n = t.facts.filter((_, i) => covered[i]).length;
  return { by: 'self', score: t.facts.length ? Math.round((n / t.facts.length) * 100) : null, corrections: [], missing: t.facts.filter((_, i) => !covered[i]), corrected: '', next: '' };
}

// ───────────────────────────── the week as a document ─────────────────────────────

export function weekMarkdown(w: StudyWeek, r: StudyRecords): string {
  const L = [`# ${w.label}`, '', w.theme, '', `Covered: ${weekProgress(w, r)}%`];
  for (const t of w.topics) {
    const k = topicKey(w.week, t.id);
    L.push('', `## ${t.subject}: ${t.title}`, '', `Goal: ${t.goal}`);
    for (const q of r.quizzes.filter((x) => x.topicKey === k)) L.push('', `- Test on ${q.localDate}: ${q.score} of ${q.total}`);
    for (const n of r.notes.filter((x) => x.topicKey === k)) {
      L.push('', `### Notes, ${n.localDate}`, '', n.text || '(photos only)');
      if (n.photos.length) L.push('', `Photos kept in Grounded: ${n.photos.length}`);
      if (!n.check) continue;
      L.push('', `Checked ${n.check.by === 'self' ? 'by me' : 'with Claude'}${n.check.score === null ? '' : `: ${n.check.score}%`}`);
      for (const c of n.check.corrections) L.push(`- Wrote: ${c.wrote}`, `  Correct: ${c.fix}`, `  Why: ${c.why}`);
      if (n.check.missing.length) L.push('', 'Still to cover:', ...n.check.missing.map((m) => `- ${m}`));
      if (n.check.corrected) L.push('', 'Corrected notes:', '', n.check.corrected);
    }
  }
  return L.join('\n') + '\n';
}
