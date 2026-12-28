import type { DeepDive, DeepGuide, DeepPhase, DeepWriting, StudyTopic } from './types';

export const DEEP_HOURS = [2, 3, 4, 5, 6];
export const BURSTS = [30, 45];
export const RESTS = [5, 10, 15];
export const MIN_TOTAL = 60;
export const MAX_TOTAL = 720;

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const texts = (v: unknown) => Array.isArray(v) && v.length > 0 && v.every(isText);
const list = <T>(v: unknown, ok: (x: T) => boolean) => Array.isArray(v) && v.length > 0 && v.every((x) => !!x && typeof x === 'object' && ok(x as T));

export function isDeepGuide(raw: unknown): raw is DeepGuide {
  const g = raw as DeepGuide;
  return (
    !!g &&
    typeof g === 'object' &&
    isText(g.question) &&
    list<DeepGuide['blocks'][number]>(
      g.blocks,
      (b) =>
        isText(b.title) &&
        isText(b.aim) &&
        isText(b.do) &&
        list<{ name: string; look: string; url?: string }>(b.read, (r) => isText(r.name) && isText(r.look) && (r.url === undefined || (isText(r.url) && /^https:\/\/\S+$/.test(r.url)))) &&
        list<{ kind: string; q: string; points: string[] }>(b.check, (c) => isText(c.kind) && isText(c.q) && texts(c.points)),
    ) &&
    list<DeepWriting>(g.write, (w) => isText(w.kind) && isText(w.title) && isText(w.reader) && isText(w.brief) && isText(w.words) && texts(w.outline) && texts(w.checklist))
  );
}

// ───────────────────────────── the shape of a session ─────────────────────────────

const WRITE_STAGES: Record<number, string[]> = {
  1: ['Plan and write a first version'],
  2: ['Plan and write a first version', 'Strengthen it and edit'],
  3: ['Plan and write a first version', 'Add evidence and answer an objection', 'Edit and finish'],
  4: ['Plan it', 'Write a first version', 'Add evidence and answer an objection', 'Edit and finish'],
};

export const STAGE_HELP: Record<string, string> = {
  'Plan it': 'Write one line for each part of the outline. Put your answer first.',
  'Plan and write a first version': 'Spend five minutes on the outline. Then write quickly, and do not edit yet.',
  'Write a first version': 'Write quickly from your outline. Do not edit yet.',
  'Strengthen it and edit': 'Add a source or number to each main point. Answer the best objection, then cut words you do not need.',
  'Add evidence and answer an objection': 'Add a source or number to each main point. Then answer the best argument against you.',
  'Edit and finish': 'Read it aloud. Cut what you do not need, then check every number and link.',
};

/** How long the test at the end of a burst takes. */
export const testMinutes = (burst: number) => Math.round(burst * 0.22);

/**
 * Bursts of learning, each ending in a test, with a break between them. About a third of the bursts go to writing.
 * `todo` lists the parts of the guide still to study, in order. Every minute of `total` is used.
 */
export function buildPhases(total: number, burst: number, rest: number, todo: number[]): DeepPhase[] {
  const rounds = Math.max(1, Math.floor((total + rest) / (burst + rest)));
  const learn = rounds === 1 ? 1 : Math.min(todo.length, rounds - Math.max(1, Math.round(rounds / 3)));
  const writes = rounds - learn;
  const stages = WRITE_STAGES[Math.min(4, writes)] ?? [];
  const test = testMinutes(burst);
  const out: DeepPhase[] = [];
  for (let i = 0; i < rounds; i++) {
    const round = i + 1;
    if (i > 0) out.push({ kind: 'break', min: rest, round: i });
    if (i < learn) out.push({ kind: 'learn', min: burst - test, round, block: todo[i] }, { kind: 'test', min: test, round, block: todo[i] });
    else out.push({ kind: 'write', min: burst - test, round, stage: stages[Math.min(i - learn, stages.length - 1)] }, { kind: 'check', min: test, round });
  }
  // What is left becomes a closing review, or a longer break in the middle when it is too short for one.
  const left = Math.max(0, total - rounds * burst - (rounds - 1) * rest);
  const breaks = out.filter((p) => p.kind === 'break');
  const wrap: DeepPhase = { kind: 'wrap', min: 0, round: 0 };
  if (!breaks.length) wrap.min = left;
  else if (left - rest >= 10) {
    out.push({ kind: 'break', min: rest, round: rounds });
    wrap.min = left - rest;
  } else breaks[Math.floor((breaks.length - 1) / 2)].min += left;
  return [...out, wrap];
}

export const isFocus = (p: DeepPhase) => p.kind !== 'break';
export const roundsOf = (p: DeepPhase[]) => Math.max(...p.map((x) => x.round));

/** Parts of a topic's guide already studied and tested in earlier dives. */
export function doneBlocks(topicKey: string, dives: DeepDive[]): Set<number> {
  const out = new Set<number>();
  if (!topicKey) return out;
  for (const d of dives) if (d.topicKey === topicKey) d.phases.forEach((p, i) => p.kind === 'test' && p.block !== undefined && i < d.at && d.answers[p.block]?.some((a) => a.shown || a.text.trim()) && out.add(p.block));
  return out;
}

/** Unstudied parts first. When everything is done, start again from the first part to refresh it. */
export function blocksToDo(guide: DeepGuide, done: Set<number>): number[] {
  const all = guide.blocks.map((_, i) => i);
  const open = all.filter((i) => !done.has(i));
  return open.length ? open : all;
}

// ───────────────────────────── time and scores ─────────────────────────────

const SPARE = 15;

/** Focused minutes, without breaks. Time far past a step's plan is left out, in case the app was simply left open. */
export function focusMinutes(d: Pick<DeepDive, 'phases' | 'spentMs'>): number {
  return Math.round(d.phases.reduce((a, p, i) => a + (isFocus(p) ? Math.min(d.spentMs[i] ?? 0, (p.min + SPARE) * 60000) : 0), 0) / 60000);
}

/** Share of the points covered in the questions that were checked, or null when none were. */
export function deepScore(d: Pick<DeepDive, 'answers'>): number | null {
  const all = Object.values(d.answers).flat().filter((a) => a.shown).flatMap((a) => a.points);
  return all.length ? Math.round((all.filter(Boolean).length / all.length) * 100) : null;
}

export const wordCount = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

export const hours = (min: number) => {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return [h && `${h} h`, (m || !h) && `${m} min`].filter(Boolean).join(' ');
};

// ───────────────────────────── guides for topics without one ─────────────────────────────

const WRITES = (title: string): DeepWriting[] => [
  {
    kind: 'Memo', title: `${title}: what we should do`, reader: 'A busy manager with five minutes', brief: 'Use what you learned to recommend one decision.', words: '300 to 400 words',
    outline: ['Your recommendation', 'The two or three facts behind it', 'The main risk', 'The next step, with a date'],
    checklist: ['The recommendation comes first.', 'Every number has a source.', 'I name the main risk.', 'Someone new to the topic could follow it.'],
  },
  {
    kind: 'Essay', title: `What do most people get wrong about ${title}?`, reader: 'A curious classmate', brief: 'Argue one clear position and support it.', words: '700 to 900 words',
    outline: ['Your position in one sentence', 'The strongest reason, with evidence', 'A second reason', 'The best objection, and your reply', 'Why it matters'],
    checklist: ['My position can be disagreed with.', 'I use at least two sources.', 'I answer a fair objection.', 'The ending says why it matters.'],
  },
  {
    kind: 'Short paper', title: `${title} in a real Kenyan case`, reader: 'A mentor in the field', brief: 'Study one real organisation, dataset or event closely.', words: '1,200 to 1,500 words',
    outline: ['Question and short answer', 'Background', 'What the evidence shows', 'What it means', 'Limits', 'Sources'],
    checklist: ['The question is narrow.', 'Facts and my own views are kept apart.', 'I state at least two limits.', 'Every source is linked.'],
  },
];

/** Used when a week file has no deep guide. Everything comes from the topic itself. */
export function guideFromTopic(t: StudyTopic): DeepGuide {
  const pick = (ways: string[]) => t.learn.filter((l) => ways.includes(l.way)).map((l) => ({ name: l.tool, look: l.do, ...(l.url ? { url: l.url } : {}) }));
  const base: { name: string; look: string; url?: string }[] = t.sources.map((s) => ({ name: s.name, look: 'Read it closely. What does it say that the lessons leave out?', url: s.url }));
  const or = <T,>(a: T[], b: T[]) => (a.length ? a : b);
  const fallback = or(base, [{ name: 'Your lecture notes or textbook', look: `Find the part on ${t.title}.` }]);
  const half = Math.ceil(t.facts.length / 2);
  const facts = (a: string[]) => or(a, ['I explained it correctly in my own words.']);
  const cases = t.questions.filter((q) => /scenario/i.test(q.level));
  return {
    question: t.goal,
    blocks: [
      {
        title: 'Master the core ideas', aim: t.goal, read: fallback, do: t.steps.map((s) => s.task).filter(Boolean).join(' ') || 'Explain each lesson aloud, then write a worked example for it.',
        check: [
          ...t.steps.map((s) => ({ kind: 'Explain', q: `${s.title}: explain it without looking.`, points: [s.text] })),
          { kind: 'Recall', q: 'Write down every key fact you remember.', points: facts(t.facts.slice(0, half)) },
        ],
      },
      {
        title: 'Go further with other sources', aim: 'Compare explanations and settle where they differ.', read: or(pick(['Watch', 'Listen', 'Course', 'Read']), fallback), do: 'Write a one-page summary in your own words. Mark anything that two sources explain differently.',
        check: [
          { kind: 'Recall', q: 'What else do you know now?', points: facts(t.facts.slice(half)) },
          { kind: 'Explain', q: 'What did a second source add or disagree with?', points: ['I named both sources.', 'I said exactly what differs.', 'I said which I trust more, and why.'] },
        ],
      },
      {
        title: 'Use it on something real', aim: 'Apply the idea to real data, a real document or a real person’s work.', read: or(pick(['Real data', 'Observe', 'Build', 'Practise']), fallback), do: 'Produce one thing you can keep: a table, a calculation, a sketch or a page of notes with sources.',
        check: [
          { kind: 'Apply', q: 'What did you produce, and what does it show?', points: ['I described one clear finding.', 'I gave its source.', 'I said what it cannot show.'] },
          { kind: 'Explain', q: 'What surprised you?', points: ['I compared it with what I expected.', 'I gave a possible reason.'] },
        ],
      },
      {
        title: 'Work through the scenarios', aim: 'Make decisions and defend them.', read: [{ name: 'Your notes from this dive', look: 'Which two ideas matter most when someone has to decide?' }], do: 'Write a difficult situation at work where this topic matters. Then answer it as if a director were waiting.',
        check: or(
          cases.map((q) => ({ kind: 'Scenario', q: q.q, points: [q.options[q.answer], q.why] })),
          [{ kind: 'Scenario', q: 'A director needs your advice on this topic in one minute. What do you say?', points: ['I gave the advice first.', 'I gave one reason with evidence.', 'I named the main risk.'] }],
        ),
      },
    ],
    write: WRITES(t.title),
  };
}

/** A plain guide for any topic the user types in. */
export function guideFromTitle(title: string): DeepGuide {
  const own = ['I used my own words.', 'I gave a specific example.', 'I checked it against my source.'];
  return {
    question: `What do I need to understand and be able to do with ${title}?`,
    blocks: [
      {
        title: 'Map the topic', aim: 'Know the main ideas and how they connect.',
        read: [{ name: 'A textbook chapter, lecture notes or official guide', look: 'What are the five words or ideas everything else depends on?' }],
        do: 'Draw a one-page map with the main ideas and lines between them.',
        check: [
          { kind: 'Recall', q: 'Redraw the map in words. What are the main ideas and how do they connect?', points: ['I named at least four ideas.', 'I explained the links between them.', 'I checked it against my source.'] },
          { kind: 'Explain', q: 'Explain the topic to a 12-year-old.', points: own },
        ],
      },
      {
        title: 'Read a primary source', aim: 'Go to the original: a report, paper, law, dataset or official page.',
        read: [{ name: 'One primary source', look: 'What is the main claim, what evidence supports it and who produced it?' }],
        do: 'Write the claim, the evidence and one weakness. Copy the link and the page numbers.',
        check: [
          { kind: 'Recall', q: 'What does the source claim, and on what evidence?', points: ['I stated the claim accurately.', 'I described the evidence.', 'I noted who produced it and when.'] },
          { kind: 'Explain', q: 'What is its weakest point?', points: ['I named one specific weakness.', 'I said how it changes the conclusion.'] },
        ],
      },
      {
        title: 'Find the disagreement', aim: 'Know what informed people argue about.',
        read: [{ name: 'Two sources that disagree', look: 'Do they disagree about facts, about method or about what matters?' }],
        do: 'Make two columns, one for each side. Then write which side you lean to, and why.',
        check: [
          { kind: 'Explain', q: 'Give the best version of the side you disagree with.', points: ['Its supporters would accept my version.', 'I used its strongest evidence.', 'I did not mock it.'] },
          { kind: 'Apply', q: 'What evidence would change your mind?', points: ['It is specific.', 'It could really be found.'] },
        ],
      },
      {
        title: 'Use it in a real case', aim: 'Make a decision with what you know.',
        read: [{ name: 'A Kenyan organisation, event or dataset', look: 'Where does this topic affect money, people or risk?' }],
        do: 'Write a situation where someone must decide something this week. Work out your advice.',
        check: [
          { kind: 'Scenario', q: 'A director asks for your advice in one minute. What do you say?', points: ['I gave the advice first.', 'I gave one reason with evidence.', 'I named the main risk.'] },
          { kind: 'Scenario', q: 'They disagree with you. How do you respond?', points: ['I showed I understood their concern.', 'I offered evidence or a small test.', 'I stayed respectful and clear.'] },
        ],
      },
    ],
    write: WRITES(title),
  };
}

/** Asks Claude for a detailed guide. It holds only the topic, never anything else from Grounded. */
export function guidePrompt(title: string, question: string): string {
  return [
    `Write a deep dive study guide on “${title}”.`,
    question.trim() && `What I want to be able to do: ${question.trim()}`,
    'I am a second-year Financial Engineering student in Kenya. I study in bursts of 30 to 45 minutes. Each burst ends with a short test, so make each block fit one burst.',
    'Search the web first. Use only free sources you have opened, and give their real https links. Prefer textbooks, official data, company reports and universities over blogs.',
    'Write 4 blocks that build on each other: core ideas, going deeper, real data (Kenyan where possible) and a hard scenario. In each, say exactly what to read or watch, what to look for, and one thing to make. Add 3 open questions with the points a good answer has. Check every calculation.',
    'Then write 3 writing tasks: a memo, an essay and a short paper.',
    'Reply with only this JSON:\n{"question":"","blocks":[{"title":"","aim":"","read":[{"name":"","look":"","url":"https://"}],"do":"","check":[{"kind":"Recall, Explain, Work it out or Scenario","q":"","points":[""]}]}],"write":[{"kind":"Memo","title":"","reader":"","brief":"","outline":[""],"words":"","checklist":[""]}]}',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function parseGuide(reply: string): DeepGuide {
  const a = reply.indexOf('{');
  const b = reply.lastIndexOf('}');
  let raw: unknown;
  try {
    raw = JSON.parse(reply.slice(a, b + 1));
  } catch {
    throw new Error('This reply is not a complete guide. Copy the whole reply, from the first { to the last }.');
  }
  // An empty link is the most common slip, and the guide is still useful without it.
  const blocks = (raw as DeepGuide)?.blocks;
  for (const block of Array.isArray(blocks) ? blocks : []) for (const r of Array.isArray(block?.read) ? block.read : []) if (r && !/^https:\/\/\S{4,}$/.test(r.url ?? '')) delete r.url;
  if (!isDeepGuide(raw)) throw new Error('This guide is missing a part. Ask Claude to send the full JSON again.');
  return raw;
}

// ───────────────────────────── feedback and saving ─────────────────────────────

export function writingPrompt(d: DeepDive, facts: string[]): string {
  const w = d.guide.write[d.writing];
  return [
    `Give me honest, kind feedback on my ${w.kind.toLowerCase()} about “${d.title}”.`,
    `TASK: ${w.title}. ${w.brief}\nREADER: ${w.reader}\nLENGTH: ${w.words}\nIT SHOULD:\n${w.checklist.map((c) => `- ${c}`).join('\n')}`,
    facts.length > 0 && `TRUSTED FACTS:\n${facts.map((f) => `- ${f}`).join('\n')}`,
    `MY WRITING:\n${d.draft.trim()}`,
    'Check facts, arithmetic, structure and clarity. Do not rewrite it for me. Put the three most useful changes first. If you are not sure that something is wrong, say so. Score it from 0 to 100 against the list above.',
    'Reply with only this JSON:\n{"score":0,"corrections":[{"wrote":"","fix":"","why":""}],"missing":[""],"corrected":"two sentences on what works well","next":"one harder question"}',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function diveMarkdown(d: DeepDive): string {
  const score = deepScore(d);
  const L = [`## Deep dive: ${d.title}`, '', `${d.localDate} · ${hours(focusMinutes(d))} focused${score === null ? '' : ` · ${score}% of answer points covered`}`, '', `Question: ${d.guide.question}`];
  d.guide.blocks.forEach((b, i) => {
    const notes = d.notes[i]?.trim();
    const answers = (d.answers[i] ?? []).map((a, n) => ({ a, c: b.check[n] })).filter(({ a, c }) => c && (a.text.trim() || a.shown));
    if (!notes && !answers.length) return;
    L.push('', `### ${b.title}`);
    if (notes) L.push('', notes);
    for (const { a, c } of answers) {
      L.push('', `**${c.q}**`, '', a.text.trim() || '(answered aloud)');
      const missed = a.shown ? c.points.filter((_, n) => !a.points[n]) : [];
      if (missed.length) L.push('', 'To add next time:', ...missed.map((m) => `- ${m}`));
    }
  });
  if (d.draft.trim()) L.push('', `### ${d.guide.write[d.writing].kind}: ${d.guide.write[d.writing].title}`, '', d.draft.trim());
  if (d.takeaway.trim()) L.push('', '### What I am taking away', '', d.takeaway.trim());
  if (d.next.trim()) L.push('', '### Next question', '', d.next.trim());
  return L.join('\n') + '\n';
}
