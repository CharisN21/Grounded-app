import { db, DATA_TABLES, PROFILE_ID, SCHEMA_VERSION } from './db';
import type { DataBundle, Review } from './types';
import { isValidLocalDate, nowTimestamp, toLocalDate, type LocalDate } from './date';
import { ALTERNATIVES, GROUNDING, INTENTIONS, labelOf, labelsOf, MOODS, RECOVERY_RESULTS, RECOVERY_TIMES, SPIRITUAL, TRIGGERS, URGES } from './constants';
import { REVIEW_SECTIONS, SUMMARY_SECTIONS } from './review';

export async function exportBundle(): Promise<DataBundle> {
  const [profile, checkIns, emotionalEntries, pauseSessions, learningSessions, eveningReflections, knowledgeItems, reviews, studyWeeks, studySteps, studyQuizzes, studyNotes, studySources, deepDives] = await Promise.all([
    db.profile.get(PROFILE_ID),
    db.checkIns.toArray(),
    db.emotionalEntries.toArray(),
    db.pauseSessions.toArray(),
    db.learningSessions.toArray(),
    db.eveningReflections.toArray(),
    db.knowledgeItems.toArray(),
    db.reviews.toArray(),
    db.studyWeeks.toArray(),
    db.studySteps.toArray(),
    db.studyQuizzes.toArray(),
    db.studyNotes.toArray(),
    db.studySources.toArray(),
    db.deepDives.toArray(),
  ]);
  return {
    app: 'grounded',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: nowTimestamp(),
    profile: profile ?? null,
    checkIns,
    emotionalEntries,
    pauseSessions,
    learningSessions,
    eveningReflections,
    knowledgeItems,
    reviews,
    studyWeeks,
    studySteps,
    studyQuizzes,
    studyNotes,
    studySources,
    deepDives,
  };
}

export interface ImportResult {
  added: number;
  tables: Record<string, number>;
}

/** Validates a backup file. Throws a readable error if it is not a Grounded backup. */
export function validateBundle(raw: unknown): DataBundle {
  if (!raw || typeof raw !== 'object') throw new Error('This file is not a Grounded backup.');
  const b = raw as Partial<DataBundle>;
  if (b.app !== 'grounded') throw new Error('This file is not a Grounded backup (missing "app": "grounded").');
  if (typeof b.schemaVersion !== 'number' || b.schemaVersion > SCHEMA_VERSION)
    throw new Error('This backup was made by a newer version of Grounded. Please update the app first.');
  for (const t of DATA_TABLES) {
    const arr = (b as Record<string, unknown>)[t];
    if (arr !== undefined && !Array.isArray(arr)) throw new Error(`Backup section "${t}" is malformed.`);
    for (const r of (arr as { id?: unknown; localDate?: unknown }[]) ?? []) {
      if (!r || typeof r.id !== 'string') throw new Error(`A record in "${t}" has no id.`);
      if ('localDate' in r && !isValidLocalDate(r.localDate)) throw new Error(`A record in "${t}" has an invalid date.`);
    }
  }
  return {
    app: 'grounded',
    schemaVersion: b.schemaVersion,
    exportedAt: b.exportedAt ?? '',
    profile: b.profile ?? null,
    checkIns: b.checkIns ?? [],
    emotionalEntries: b.emotionalEntries ?? [],
    pauseSessions: b.pauseSessions ?? [],
    learningSessions: b.learningSessions ?? [],
    eveningReflections: b.eveningReflections ?? [],
    knowledgeItems: b.knowledgeItems ?? [],
    reviews: b.reviews ?? [],
    studyWeeks: b.studyWeeks ?? [],
    studySteps: b.studySteps ?? [],
    studyQuizzes: b.studyQuizzes ?? [],
    studyNotes: b.studyNotes ?? [],
    studySources: b.studySources ?? [],
    deepDives: b.deepDives ?? [],
  };
}

/**
 * merge: records with the same id are replaced by the backup copy, others are kept.
 * replace: everything currently stored is removed first.
 */
export async function importBundle(bundle: DataBundle, strategy: 'merge' | 'replace'): Promise<ImportResult> {
  const tables: Record<string, number> = {};
  await db.transaction('rw', [db.profile, ...DATA_TABLES.map((t) => db[t])], async () => {
    if (strategy === 'replace') {
      await Promise.all(DATA_TABLES.map((t) => db[t].clear()));
      await db.profile.clear();
    }
    if (bundle.profile) await db.profile.put({ ...bundle.profile, id: PROFILE_ID });
    for (const t of DATA_TABLES) {
      const rows = bundle[t] as { id: string }[];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (rows.length) await (db[t] as any).bulkPut(rows);
      tables[t] = rows.length;
    }
  });
  return { added: Object.values(tables).reduce((a, b) => a + b, 0), tables };
}

// ───────────────────────────── CSV ─────────────────────────────

export function toCsv(rows: Record<string, unknown>[], columns: string[]): string {
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return '';
    const s = Array.isArray(v) ? v.join('; ') : String(v);
    // guard against spreadsheet formula injection
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return [columns.join(','), ...rows.map((r) => columns.map((c) => esc(r[c])).join(','))].join('\r\n');
}

export function checkInsCsv(b: DataBundle): string {
  const rows = [...b.checkIns]
    .sort((x, y) => x.localDate.localeCompare(y.localDate) || x.createdAt.localeCompare(y.createdAt))
    .map((c) => ({
      date: c.localDate,
      time: c.timestamp,
      mood: labelOf(MOODS, c.mood),
      energy: c.energy,
      intention: labelOf(INTENTIONS, c.intention),
      intention_notes: c.intentionNotes,
      spiritual_anchor: labelOf(SPIRITUAL, c.spiritualityStatus),
      spiritual_notes: c.spiritualityStatus === 'private' ? '' : c.spiritualityNotes,
      id: c.id,
    }));
  return toCsv(rows, ['date', 'time', 'mood', 'energy', 'intention', 'intention_notes', 'spiritual_anchor', 'spiritual_notes', 'id']);
}

export function emotionalCsv(b: DataBundle): string {
  const entries = b.emotionalEntries.filter((e) => !e.draft).map((e) => ({
    date: e.localDate,
    time: e.timestamp,
    type: e.entryType,
    emotion: labelOf(MOODS, e.emotion),
    energy: e.energy,
    intensity_before: e.intensity,
    intensity_after: '',
    triggers: labelsOf(TRIGGERS, e.triggerCategories),
    trigger_note: e.triggerNote,
    what_happened: e.whatHappened,
    feelings: e.feelings,
    thoughts: e.thoughts,
    urges: labelsOf(URGES, e.urgeCategories),
    response: e.response,
    actions_taken: labelsOf(ALTERNATIVES, e.responseActions),
    healthier_response: e.healthierResponse,
    need: e.need,
    grounding: '',
    helped: labelOf(RECOVERY_RESULTS, e.responseEffectiveness),
    recovery_time: labelOf(RECOVERY_TIMES, e.recoveryDuration),
    protective_change: e.protectiveChange,
    repair: e.repairNeeded ?? '',
    resume_action: e.resumeAction,
    notes: [e.comment, e.reflection, e.recoveryNotes].filter(Boolean).join(' | '),
    id: e.id,
  }));
  const pauses = b.pauseSessions.map((p) => ({
    date: p.localDate,
    time: p.timestamp,
    type: 'pause',
    emotion: labelOf(MOODS, p.emotion),
    energy: '',
    intensity_before: p.intensityBefore,
    intensity_after: p.intensityAfter,
    triggers: labelOf(TRIGGERS, p.trigger),
    trigger_note: p.triggerNote,
    what_happened: p.whatHappened,
    feelings: p.feelingNote,
    thoughts: p.escaping ? `Trying to escape: ${p.escaping}` : '',
    urges: labelOf(URGES, p.urge),
    response: '',
    actions_taken: labelsOf(ALTERNATIVES, p.selectedAlternativeAction),
    healthier_response: '',
    need: p.need,
    grounding: labelOf(GROUNDING, p.selectedGroundingExercise),
    helped: labelOf(RECOVERY_RESULTS, p.recoveryStatus),
    recovery_time: labelOf(RECOVERY_TIMES, p.recoveryDuration),
    protective_change: '',
    repair: '',
    resume_action: p.followUpAction,
    notes: p.notes,
    id: p.id,
  }));
  const rows = [...entries, ...pauses].sort((x, y) => String(x.time).localeCompare(String(y.time)));
  return toCsv(rows, Object.keys(entries[0] ?? pauses[0] ?? { date: '', time: '', type: '', id: '' }));
}

export function learningCsv(b: DataBundle): string {
  const rows = [...b.learningSessions]
    .sort((x, y) => x.startTime.localeCompare(y.startTime))
    .map((s) => ({
      date: s.localDate,
      start: s.startTime,
      end: s.endTime ?? '',
      category: s.category,
      subject: s.subject,
      topic: s.topic,
      question: s.question,
      resource: s.resource,
      planned_minutes: s.plannedMinutes,
      duration_minutes: s.duration,
      completed: s.completed ? 'yes' : 'no',
      focus: s.focusRating,
      interest: s.naturalInterestRating,
      difficulty: s.difficultyRating,
      energy_before: s.energyBefore,
      energy_after: s.energyAfter,
      explain_from_memory: s.explainRating,
      three_things_learned: s.learningSummary,
      own_words: s.recallExplanation,
      example: s.example,
      unanswered_question: s.unansweredQuestion,
      follow_up_questions: s.followUpQuestions,
      marked_for_revision: s.markedForRevision ? 'yes' : 'no',
      id: s.id,
    }));
  const cols = [
    'date', 'start', 'end', 'category', 'subject', 'topic', 'question', 'resource', 'planned_minutes', 'duration_minutes', 'completed',
    'focus', 'interest', 'difficulty', 'energy_before', 'energy_after', 'explain_from_memory', 'three_things_learned', 'own_words',
    'example', 'unanswered_question', 'follow_up_questions', 'marked_for_revision', 'id',
  ];
  return toCsv(rows, cols);
}

// ───────────────────────────── Markdown review ─────────────────────────────

export function reviewMarkdown(opts: {
  name: string;
  review: Pick<Review, 'dateRange' | 'dataCoverage' | 'observations' | 'userInterpretations' | 'nextSteps'>;
  evidence: Record<string, string>;
}): string {
  const { name, review, evidence } = opts;
  const L: string[] = [];
  L.push(`# ${name ? name + '’s' : 'Personal'} 14-day review`);
  L.push('');
  L.push(`**Period:** ${review.dateRange.start} to ${review.dateRange.end}  `);
  L.push(`**Data coverage:** entries recorded on ${review.dataCoverage.daysWithEntries} of ${review.dataCoverage.totalDays} days  `);
  L.push(`**Exported:** ${toLocalDate()}`);
  L.push('');
  L.push('> How to read this: *Data-supported observations* come only from logged entries. *My interpretations* are my own words. *To test* are ideas, not conclusions. Days without entries are simply unrecorded.');
  L.push('');
  L.push('## 1. Data-supported observations');
  L.push('');
  for (const s of SUMMARY_SECTIONS) {
    if (s.key === 'experiments') continue;
    L.push(`### ${s.title}`);
    L.push(review.observations[s.key]?.trim() || '_No observation._');
    L.push('');
  }
  L.push('## 2. My interpretations');
  L.push('');
  for (const sec of REVIEW_SECTIONS) {
    L.push(`### ${sec.title}`);
    if (sec.note) L.push(`_${sec.note}_`);
    L.push('');
    for (const q of sec.questions) {
      const a = review.userInterpretations[q.id]?.trim();
      L.push(`**${q.text}**  `);
      if (evidence[q.id]) L.push(`<small>Data: ${evidence[q.id]}</small>  `);
      L.push(a ? a : '_Not answered._');
      L.push('');
    }
  }
  L.push('## 3. To test in January');
  L.push('');
  L.push(review.observations.experiments?.trim() || '_None yet._');
  if (review.nextSteps.trim()) {
    L.push('');
    L.push('### My own next steps');
    L.push(review.nextSteps.trim());
  }
  L.push('');
  L.push('---');
  L.push('_Generated by Grounded, a private self-reflection tool. Not therapy, diagnosis or emergency support._');
  return L.join('\n');
}

// ───────────────────────────── download helper ─────────────────────────────

export function download(filename: string, content: string, mime: string) {
  const blob = new Blob([mime.startsWith('text/csv') ? '\uFEFF' + content : content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const stamp = (d: LocalDate = toLocalDate()) => d;
