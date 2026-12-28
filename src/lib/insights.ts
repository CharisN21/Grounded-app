/**
 * Pattern analysis over real entries only.
 *
 * Principles enforced here (and covered by unit tests):
 *  - Nothing is computed for days without entries: missing days are gaps, never zeros.
 *  - Every observation is gated by a minimum sample size; below it we say so.
 *  - Language describes co-occurrence ("on days when…"), never causation.
 */
import {
  ALTERNATIVES,
  HELPFUL_RESULTS,
  labelOf,
  MOODS,
  RECOVERY_RESULTS,
  RECOVERY_TIMES,
  SETTLED_MOODS,
  SPIRITUAL,
  TRIGGERS,
  URGES,
  type Option,
} from './constants';
import { datesInRange, hourFromTimestamp, inRange, type LocalDate } from './date';
import type { DailyCheckIn, EmotionalEntry, EveningReflection, LearningSession, PauseSession } from './types';

export const MIN = {
  chart: 1, // show a chart with any real data, but label small samples
  smallSample: 5, // below this, charts carry an "early data" note
  group: 2, // minimum observations per group in a comparison
  comparison: 4, // minimum total observations for a comparison
  insight: 2, // minimum occurrences before a card mentions a pattern
};

export interface Dataset {
  checkIns: DailyCheckIn[];
  emotional: EmotionalEntry[];
  pauses: PauseSession[];
  learning: LearningSession[];
  evenings: EveningReflection[];
}

export interface Count {
  key: string;
  label: string;
  count: number;
}

export function filterDataset(ds: Dataset, start: LocalDate, end: LocalDate): Dataset {
  const f = <T extends { localDate: LocalDate }>(xs: T[]) => xs.filter((x) => inRange(x.localDate, start, end));
  return {
    checkIns: f(ds.checkIns),
    emotional: f(ds.emotional).filter((e) => !e.draft),
    pauses: f(ds.pauses),
    learning: f(ds.learning),
    evenings: f(ds.evenings),
  };
}

export function countValues(values: (string | null | undefined)[], options: Option[]): Count[] {
  const m = new Map<string, number>();
  for (const v of values) if (v) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m.entries()]
    .map(([key, count]) => ({ key, label: labelOf(options, key), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const nums = (xs: (number | null | undefined)[]) => xs.filter((x): x is number => typeof x === 'number');
export const round1 = (x: number | null) => (x === null ? null : Math.round(x * 10) / 10);

// ───────────────────────────── coverage ─────────────────────────────

export function coverage(ds: Dataset, start: LocalDate, end: LocalDate) {
  const days = datesInRange(start, end);
  const logged = new Set<string>();
  [...ds.checkIns, ...ds.emotional, ...ds.pauses, ...ds.learning, ...ds.evenings].forEach((r) => {
    if (inRange(r.localDate, start, end)) logged.add(r.localDate);
  });
  return { totalDays: days.length, daysWithEntries: logged.size, loggedDates: logged, days };
}

// ───────────────────────────── emotional ─────────────────────────────

export function emotionalStats(ds: Dataset) {
  const moodObs = [
    ...ds.checkIns.map((c) => c.mood),
    ...ds.emotional.filter((e) => e.entryType !== 'recovery').map((e) => e.emotion),
    ...ds.pauses.map((p) => p.emotion),
  ];
  const moodDistribution = countValues(moodObs, MOODS);

  // energy by day: only days that have energy readings; others stay null (gap)
  const energyByDate = new Map<string, number[]>();
  const pushE = (d: string, e: number | null) => {
    if (typeof e !== 'number') return;
    energyByDate.set(d, [...(energyByDate.get(d) ?? []), e]);
  };
  ds.checkIns.forEach((c) => pushE(c.localDate, c.energy));
  ds.emotional.forEach((e) => pushE(e.localDate, e.energy));

  const intensityPoints = [
    ...ds.emotional
      .filter((e) => typeof e.intensity === 'number')
      .map((e) => ({ localDate: e.localDate, timestamp: e.timestamp, intensity: e.intensity as number, source: e.entryType as string })),
    ...ds.pauses
      .filter((p) => typeof p.intensityBefore === 'number')
      .map((p) => ({ localDate: p.localDate, timestamp: p.timestamp, intensity: p.intensityBefore as number, source: 'pause' })),
  ].sort((a, b) => a.timestamp.localeCompare(b.timestamp));

  const triggers = countValues([...ds.emotional.flatMap((e) => e.triggerCategories), ...ds.pauses.map((p) => p.trigger)], TRIGGERS);
  const urges = countValues([...ds.emotional.flatMap((e) => e.urgeCategories), ...ds.pauses.map((p) => p.urge)], URGES);
  const responses = countValues(
    [...ds.emotional.flatMap((e) => e.responseActions), ...ds.pauses.flatMap((p) => p.selectedAlternativeAction)],
    ALTERNATIVES,
  );

  // per action: how often used where an outcome was rated, and how often rated helpful
  const outcomeRows: { action: string; outcome: string }[] = [
    ...ds.pauses.flatMap((p) => (p.recoveryStatus ? p.selectedAlternativeAction.map((a) => ({ action: a, outcome: p.recoveryStatus! })) : [])),
    ...ds.emotional.flatMap((e) =>
      e.responseEffectiveness ? e.responseActions.map((a) => ({ action: a, outcome: e.responseEffectiveness! })) : [],
    ),
  ];
  const helpMap = new Map<string, { rated: number; helpful: number }>();
  outcomeRows.forEach(({ action, outcome }) => {
    const r = helpMap.get(action) ?? { rated: 0, helpful: 0 };
    r.rated++;
    if (HELPFUL_RESULTS.has(outcome)) r.helpful++;
    helpMap.set(action, r);
  });
  const helpfulResponses = [...helpMap.entries()]
    .map(([key, v]) => ({ key, label: labelOf(ALTERNATIVES, key), rated: v.rated, helpful: v.helpful, count: v.helpful }))
    .sort((a, b) => b.helpful - a.helpful || b.rated - a.rated);

  const recoveryDurations = countValues(
    [...ds.emotional.map((e) => e.recoveryDuration), ...ds.pauses.map((p) => p.recoveryDuration)],
    RECOVERY_TIMES,
  );
  // keep the natural order of recovery durations for charts
  const recoveryDurationsOrdered = RECOVERY_TIMES.map((o) => ({
    key: o.value,
    label: o.label,
    count: recoveryDurations.find((r) => r.key === o.value)?.count ?? 0,
  }));
  const recoveryOutcomes = countValues(
    [...ds.pauses.map((p) => p.recoveryStatus), ...ds.emotional.map((e) => e.responseEffectiveness)],
    RECOVERY_RESULTS,
  );

  return {
    moodObservations: moodObs.filter(Boolean).length,
    moodDistribution,
    energyByDate,
    intensityPoints,
    triggers,
    urges,
    responses,
    helpfulResponses,
    recoveryDurations,
    recoveryDurationsOrdered,
    recoveryOutcomes,
    pauseCount: ds.pauses.length,
    recoveryEntries: ds.emotional.filter((e) => e.entryType === 'recovery').length,
    detailedEntries: ds.emotional.filter((e) => e.entryType === 'detailed').length,
    quickEntries: ds.emotional.filter((e) => e.entryType === 'quick').length,
  };
}

export function energySeries(ds: Dataset, start: LocalDate, end: LocalDate) {
  const { energyByDate } = emotionalStats(ds);
  return datesInRange(start, end).map((d) => {
    const vals = energyByDate.get(d);
    return { localDate: d, energy: vals ? round1(avg(vals)) : null, readings: vals?.length ?? 0 };
  });
}

// ───────────────────────────── learning ─────────────────────────────

export function learningStats(ds: Dataset) {
  const s = ds.learning;
  const completed = s.filter((x) => x.completed);
  const minutes = s.reduce((a, x) => a + (x.duration || 0), 0);
  const byCategory = (['academic', 'independent'] as const).map((c) => {
    const xs = s.filter((x) => x.category === c);
    return {
      key: c,
      label: c === 'academic' ? 'Academic' : 'Independent',
      count: xs.length,
      minutes: xs.reduce((a, x) => a + (x.duration || 0), 0),
    };
  });
  const subjMap = new Map<string, { count: number; minutes: number; interest: number[] }>();
  s.forEach((x) => {
    const k = x.subject || 'Unspecified';
    const r = subjMap.get(k) ?? { count: 0, minutes: 0, interest: [] };
    r.count++;
    r.minutes += x.duration || 0;
    if (typeof x.naturalInterestRating === 'number') r.interest.push(x.naturalInterestRating);
    subjMap.set(k, r);
  });
  const subjects = [...subjMap.entries()]
    .map(([label, v]) => ({ key: label, label, count: v.count, minutes: v.minutes, avgInterest: round1(avg(v.interest)), interestN: v.interest.length }))
    .sort((a, b) => b.count - a.count || b.minutes - a.minutes);

  const byLength = new Map<number, { sessions: number; completed: number }>();
  s.forEach((x) => {
    const r = byLength.get(x.plannedMinutes) ?? { sessions: 0, completed: 0 };
    r.sessions++;
    if (x.completed) r.completed++;
    byLength.set(x.plannedMinutes, r);
  });
  const lengths = [...byLength.entries()].map(([len, v]) => ({ length: len, label: `${len} min`, ...v })).sort((a, b) => a.length - b.length);

  const ratingSeries = [...s]
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
    .map((x, i) => ({ n: i + 1, localDate: x.localDate, subject: x.subject, focus: x.focusRating, interest: x.naturalInterestRating, explain: x.explainRating }));

  const recallUsed = s.filter((x) => x.learningSummary.trim() || x.recallExplanation.trim() || x.example.trim()).length;

  // time-of-day of sessions, by recorded wall-clock hour
  const parts = { morning: [] as number[], afternoon: [] as number[], evening: [] as number[] };
  s.forEach((x) => {
    const h = hourFromTimestamp(x.startTime);
    if (h === null || typeof x.focusRating !== 'number') return;
    const p = h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'afternoon' : 'evening';
    parts[p].push(x.focusRating);
  });
  const focusByPart = (Object.keys(parts) as (keyof typeof parts)[]).map((k) => ({ key: k, label: k[0].toUpperCase() + k.slice(1), n: parts[k].length, avg: round1(avg(parts[k])) }));

  return {
    sessions: s.length,
    completed: completed.length,
    minutes,
    byCategory,
    subjects,
    lengths,
    ratingSeries,
    avgFocus: round1(avg(nums(s.map((x) => x.focusRating)))),
    avgInterest: round1(avg(nums(s.map((x) => x.naturalInterestRating)))),
    avgExplain: round1(avg(nums(s.map((x) => x.explainRating)))),
    explainN: nums(s.map((x) => x.explainRating)).length,
    recallUsed,
    focusByPart,
    revision: s.filter((x) => x.markedForRevision).length,
  };
}

// ───────────────────────────── cross-pattern ─────────────────────────────

export interface Comparison {
  enough: boolean;
  reason?: string;
  rows: { label: string; n: number; value: number | null }[];
  sentence?: string;
}

export function energyByMood(ds: Dataset): Comparison {
  const pairs = [
    ...ds.checkIns.filter((c) => c.mood && typeof c.energy === 'number').map((c) => ({ mood: c.mood!, energy: c.energy! })),
    ...ds.emotional.filter((e) => e.emotion && typeof e.energy === 'number').map((e) => ({ mood: e.emotion!, energy: e.energy! })),
  ];
  const groups = new Map<string, number[]>();
  pairs.forEach((p) => groups.set(p.mood, [...(groups.get(p.mood) ?? []), p.energy]));
  const rows = [...groups.entries()]
    .filter(([, v]) => v.length >= MIN.group)
    .map(([k, v]) => ({ label: labelOf(MOODS, k), n: v.length, value: round1(avg(v)) }))
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  if (pairs.length < MIN.comparison || rows.length < 2)
    return { enough: false, rows, reason: `Needs at least ${MIN.comparison} check-ins with both mood and energy, and two moods recorded ${MIN.group}+ times. You have ${pairs.length}.` };
  const hi = rows[0];
  const lo = rows[rows.length - 1];
  return {
    enough: true,
    rows,
    sentence:
      hi.value !== lo.value
        ? `When you recorded "${hi.label}", your energy averaged ${hi.value}/5 (${hi.n} readings); with "${lo.label}" it averaged ${lo.value}/5 (${lo.n} readings).`
        : `Your energy looked similar across the moods you recorded.`,
  };
}

export function energyVsFocus(ds: Dataset): Comparison {
  const xs = ds.learning.filter((s) => typeof s.energyBefore === 'number' && typeof s.focusRating === 'number');
  const high = xs.filter((s) => s.energyBefore! >= 4).map((s) => s.focusRating!);
  const mid = xs.filter((s) => s.energyBefore === 3).map((s) => s.focusRating!);
  const low = xs.filter((s) => s.energyBefore! <= 2).map((s) => s.focusRating!);
  const rows = [
    { label: 'Higher energy (4–5)', n: high.length, value: round1(avg(high)) },
    { label: 'Middle energy (3)', n: mid.length, value: round1(avg(mid)) },
    { label: 'Lower energy (1–2)', n: low.length, value: round1(avg(low)) },
  ];
  if (xs.length < MIN.comparison || high.length < MIN.group || low.length < MIN.group)
    return {
      enough: false,
      rows,
      reason: `Needs ${MIN.group}+ sessions started with higher energy and ${MIN.group}+ with lower energy (rated before the session). You have ${high.length} and ${low.length}.`,
    };
  const h = rows[0].value!;
  const l = rows[2].value!;
  const sentence =
    Math.abs(h - l) < 0.5
      ? `Your focus ratings were similar whether you started with higher or lower energy.`
      : h > l
        ? `Your focus ratings were higher (${h}/5) in sessions you started with higher energy than in those you started with lower energy (${l}/5).`
        : `Interestingly, your focus ratings were higher (${l}/5) in sessions started with lower energy than with higher energy (${h}/5).`;
  return { enough: true, rows, sentence };
}

export function moodVsLearning(ds: Dataset): Comparison {
  const moodByDate = new Map<string, string>();
  [...ds.checkIns].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).forEach((c) => c.mood && moodByDate.set(c.localDate, c.mood));
  const settled: number[] = [];
  const unsettled: number[] = [];
  ds.learning.forEach((s) => {
    const m = moodByDate.get(s.localDate);
    if (!m || typeof s.naturalInterestRating !== 'number' || typeof s.focusRating !== 'number') return;
    const engagement = (s.naturalInterestRating + s.focusRating) / 2;
    (SETTLED_MOODS.has(m) ? settled : unsettled).push(engagement);
  });
  const rows = [
    { label: 'Days you arrived "Good" or "Okay"', n: settled.length, value: round1(avg(settled)) },
    { label: 'Days you arrived with a harder feeling', n: unsettled.length, value: round1(avg(unsettled)) },
  ];
  if (settled.length < MIN.group || unsettled.length < MIN.group)
    return {
      enough: false,
      rows,
      reason: `Needs ${MIN.group}+ rated sessions on each kind of day (with a morning check-in mood). You have ${settled.length} and ${unsettled.length}.`,
    };
  const a = rows[0].value!;
  const b = rows[1].value!;
  return {
    enough: true,
    rows,
    sentence:
      Math.abs(a - b) < 0.5
        ? `Your learning engagement (focus + interest) looked similar regardless of how you arrived that day.`
        : `Your learning engagement averaged ${a}/5 on days you arrived "Good" or "Okay", and ${b}/5 on days you arrived with a harder feeling.`,
  };
}

export function triggerResponseTable(ds: Dataset) {
  const rows: { trigger: string; action: string }[] = [
    ...ds.emotional.flatMap((e) => e.triggerCategories.flatMap((t) => e.responseActions.map((a) => ({ trigger: t, action: a })))),
    ...ds.pauses.flatMap((p) => (p.trigger ? p.selectedAlternativeAction.map((a) => ({ trigger: p.trigger!, action: a })) : [])),
  ];
  const map = new Map<string, Map<string, number>>();
  rows.forEach(({ trigger, action }) => {
    const m = map.get(trigger) ?? new Map();
    m.set(action, (m.get(action) ?? 0) + 1);
    map.set(trigger, m);
  });
  return [...map.entries()]
    .map(([t, m]) => ({
      trigger: labelOf(TRIGGERS, t),
      total: [...m.values()].reduce((a, b) => a + b, 0),
      actions: [...m.entries()].sort((a, b) => b[1] - a[1]).map(([a, n]) => ({ label: labelOf(ALTERNATIVES, a), n })),
    }))
    .sort((a, b) => b.total - a.total);
}

// ───────────────────────────── spiritual (never scored) ─────────────────────────────

export function spiritualStats(ds: Dataset) {
  const latestByDate = new Map<string, DailyCheckIn>();
  [...ds.checkIns].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt)).forEach((c) => {
    if (c.spiritualityStatus) latestByDate.set(c.localDate, c);
  });
  const vals = [...latestByDate.values()];
  return {
    daysLogged: vals.length,
    dedicatedDays: vals.filter((c) => c.spiritualityStatus === 'dedicated').length,
    briefDays: vals.filter((c) => c.spiritualityStatus === 'brief').length,
    notYetDays: vals.filter((c) => c.spiritualityStatus === 'not_yet').length,
    privateDays: vals.filter((c) => c.spiritualityStatus === 'private').length,
    notes: vals.filter((c) => c.spiritualityNotes.trim()).map((c) => ({ localDate: c.localDate, text: c.spiritualityNotes, status: labelOf(SPIRITUAL, c.spiritualityStatus) })),
  };
}

// ───────────────────────────── insight cards ─────────────────────────────

export interface InsightCard {
  id: string;
  text: string;
  basis: string;
  area: 'emotional' | 'learning' | 'cross' | 'spiritual';
}

export function insightCards(ds: Dataset): InsightCard[] {
  const out: InsightCard[] = [];
  const em = emotionalStats(ds);
  const ln = learningStats(ds);

  const topTrigger = em.triggers[0];
  if (topTrigger && topTrigger.count >= MIN.insight) {
    out.push({
      id: 'trigger',
      area: 'emotional',
      text: `"${topTrigger.label}" was the trigger you recorded most often (${topTrigger.count} times).`,
      basis: `From ${em.triggers.reduce((a, t) => a + t.count, 0)} trigger selections.`,
    });
  }

  const helpful = em.helpfulResponses.filter((h) => h.helpful >= MIN.insight);
  if (helpful[0]) {
    const h = helpful[0];
    out.push({
      id: 'helpful',
      area: 'emotional',
      text: `You reported that "${h.label.toLowerCase()}" helped considerably or settled you on ${h.helpful} of the ${h.rated} occasions you used it and rated the outcome.`,
      basis: 'From PAUSE sessions and entries where you rated how much a response helped.',
    });
  }

  const quickRecovery = em.recoveryDurations.find((r) => r.key === 'lt10');
  const totalRecov = em.recoveryDurations.reduce((a, r) => a + r.count, 0);
  if (totalRecov >= MIN.smallSample && quickRecovery) {
    out.push({
      id: 'recovery-time',
      area: 'emotional',
      text: `In ${quickRecovery.count} of ${totalRecov} recorded episodes you settled in under 10 minutes.`,
      basis: `From ${totalRecov} episodes with a recovery time.`,
    });
  }

  const topUrge = em.urges[0];
  if (topUrge && topUrge.count >= MIN.insight) {
    out.push({
      id: 'urge',
      area: 'emotional',
      text: `The urge you noticed most often was "${topUrge.label.toLowerCase()}" (${topUrge.count} times). Noticing it is useful information, not a verdict.`,
      basis: 'From urge selections in entries and PAUSE sessions.',
    });
  }

  const cat = ln.byCategory;
  if (ln.sessions >= MIN.smallSample) {
    const [a, i] = cat;
    if (a.count !== i.count)
      out.push({
        id: 'category',
        area: 'learning',
        text: `${a.count > i.count ? 'Academic' : 'Independent'} learning made up most of your sessions (${Math.max(a.count, i.count)} of ${ln.sessions}).`,
        basis: `${ln.sessions} learning sessions.`,
      });
  }

  const interested = ln.subjects.filter((s) => s.interestN >= MIN.insight && (s.avgInterest ?? 0) >= 4);
  if (interested[0]) {
    out.push({
      id: 'interest',
      area: 'learning',
      text: `You rated your natural interest in ${interested[0].label} at ${interested[0].avgInterest}/5 on average across ${interested[0].interestN} sessions.`,
      basis: 'Interest ratings from learning sessions.',
    });
  }

  const lens = ln.lengths.filter((l) => l.sessions >= MIN.insight);
  if (lens.length >= 2) {
    const best = [...lens].sort((a, b) => b.completed - a.completed || b.completed / b.sessions - a.completed / a.sessions)[0];
    const others = lens.filter((l) => l !== best);
    out.push({
      id: 'length',
      area: 'learning',
      text: `You completed ${best.completed} of ${best.sessions} sessions using the ${best.length}-minute format, compared with ${others
        .map((o) => `${o.completed} of ${o.sessions} at ${o.length} minutes`)
        .join(' and ')}.`,
      basis: 'Planned session length vs. sessions you marked as completed.',
    });
  }

  const bestPart = ln.focusByPart.filter((p) => p.n >= MIN.group).sort((a, b) => (b.avg ?? 0) - (a.avg ?? 0));
  if (bestPart.length >= 2 && bestPart[0].avg !== bestPart[bestPart.length - 1].avg) {
    out.push({
      id: 'time-of-day',
      area: 'learning',
      text: `Your highest average focus ratings were in ${bestPart[0].label.toLowerCase()} sessions (${bestPart[0].avg}/5 across ${bestPart[0].n}).`,
      basis: 'Focus ratings grouped by the time you started.',
    });
  }

  const ef = energyVsFocus(ds);
  if (ef.enough && ef.sentence) out.push({ id: 'energy-focus', area: 'cross', text: ef.sentence, basis: 'A co-occurrence, not a cause.' });

  const ml = moodVsLearning(ds);
  if (ml.enough && ml.sentence) out.push({ id: 'mood-learning', area: 'cross', text: ml.sentence, basis: 'A co-occurrence, not a cause.' });

  const sp = spiritualStats(ds);
  if (sp.daysLogged >= MIN.insight && sp.dedicatedDays + sp.briefDays > 0) {
    out.push({
      id: 'spiritual',
      area: 'spiritual',
      text: `You noted making space for God on ${sp.dedicatedDays + sp.briefDays} day${sp.dedicatedDays + sp.briefDays === 1 ? '' : 's'}.`,
      basis: 'A record for your own reflection. It is not a score.',
    });
  }

  return out;
}

// ───────────────────────────── progression series ─────────────────────────────

export interface JourneyCell {
  localDate: string;
  logged: boolean;
  energy: number | null; // average energy that day, if any reading
  minutes: number;
  sessions: number;
  emotional: number;
  anchor: boolean; // a spiritual anchor was noted (not shown as a score)
}

/** One cell per calendar day. Unlogged days stay unlogged: never zero-filled as "bad" days. */
export function journeyCells(ds: Dataset, start: LocalDate, end: LocalDate): JourneyCell[] {
  const series = energySeries(ds, start, end);
  const cov = coverage(ds, start, end);
  return series.map((d) => {
    const ls = ds.learning.filter((s) => s.localDate === d.localDate);
    return {
      localDate: d.localDate,
      logged: cov.loggedDates.has(d.localDate),
      energy: d.energy,
      minutes: ls.reduce((a, s) => a + (s.duration || 0), 0),
      sessions: ls.length,
      emotional: ds.emotional.filter((e) => e.localDate === d.localDate).length + ds.pauses.filter((p) => p.localDate === d.localDate).length,
      anchor: ds.checkIns.some((c) => c.localDate === d.localDate && (c.spiritualityStatus === 'dedicated' || c.spiritualityStatus === 'brief')),
    };
  });
}

/** Learning minutes per day by stream, plus a running total (progression). */
export function learningByDay(ds: Dataset, start: LocalDate, end: LocalDate) {
  let running = 0;
  return datesInRange(start, end).map((d) => {
    const ls = ds.learning.filter((s) => s.localDate === d);
    const academic = ls.filter((s) => s.category === 'academic').reduce((a, s) => a + (s.duration || 0), 0);
    const independent = ls.filter((s) => s.category === 'independent').reduce((a, s) => a + (s.duration || 0), 0);
    running += academic + independent;
    return { localDate: d, academic, independent, total: academic + independent, cumulative: running, sessions: ls.length };
  });
}

/** Intensity before and after each PAUSE where both were rated. */
export function pauseShifts(ds: Dataset) {
  const rows = ds.pauses
    .filter((p) => typeof p.intensityBefore === 'number' && typeof p.intensityAfter === 'number')
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
    .map((p) => ({ id: p.id, localDate: p.localDate, before: p.intensityBefore as number, after: p.intensityAfter as number }));
  return {
    rows,
    avgBefore: round1(avg(rows.map((r) => r.before))),
    avgAfter: round1(avg(rows.map((r) => r.after))),
    eased: rows.filter((r) => r.after < r.before).length,
  };
}
