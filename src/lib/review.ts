import {
  coverage,
  emotionalStats,
  energyVsFocus,
  learningStats,
  MIN,
  moodVsLearning,
  spiritualStats,
  type Dataset,
} from './insights';
import type { SummaryKey } from './types';
import type { LocalDate } from './date';

export const SUMMARY_SECTIONS: { key: SummaryKey; title: string }[] = [
  { key: 'emotionalPatterns', title: 'Emotional patterns' },
  { key: 'commonTriggers', title: 'Common triggers' },
  { key: 'recoveryStrategies', title: 'Helpful recovery strategies' },
  { key: 'learningPatterns', title: 'Learning patterns' },
  { key: 'learningDurations', title: 'Preferred learning durations' },
  { key: 'interests', title: 'Intellectual interests' },
  { key: 'spiritual', title: 'Spiritual routine observations' },
  { key: 'support', title: 'Difficulties that may need additional support' },
  { key: 'habits', title: 'Habits worth retaining' },
  { key: 'experiments', title: 'Suggested experiments for January (to be tested)' },
];

export interface ReviewQuestion {
  id: string;
  text: string;
}
export interface ReviewSection {
  id: string;
  title: string;
  questions: ReviewQuestion[];
  note?: string;
}

export const REVIEW_SECTIONS: ReviewSection[] = [
  {
    id: 'emotional',
    title: 'Emotional development',
    questions: [
      { id: 'em_mood', text: 'How did my mood vary?' },
      { id: 'em_triggers', text: 'What repeatedly triggered difficult emotions?' },
      { id: 'em_vulnerable', text: 'What situations made me vulnerable to unhealthy coping?' },
      { id: 'em_helped', text: 'What responses helped?' },
      { id: 'em_recovery', text: 'How long did recovery usually take?' },
      { id: 'em_early', text: 'Did I become better at recognising emotions early?' },
      { id: 'em_environment', text: 'What environmental changes should I make?' },
    ],
  },
  {
    id: 'learning',
    title: 'Learning development',
    questions: [
      { id: 'ln_sessions', text: 'How many sessions did I complete?' },
      { id: 'ln_subjects', text: 'What subjects attracted my attention?' },
      { id: 'ln_lengths', text: 'Which session lengths were most sustainable?' },
      { id: 'ln_concentration', text: 'When did I concentrate most naturally?' },
      { id: 'ln_recall', text: 'Did active recall help?' },
      { id: 'ln_deeper', text: 'Which topics deserve deeper study in January?' },
      { id: 'ln_methods', text: 'What learning methods should I continue?' },
    ],
  },
  {
    id: 'spiritual',
    title: 'Spiritual reflection',
    note: 'This is for reflection only. Your relationship with God is not scored.',
    questions: [
      { id: 'sp_often', text: 'How often did I make space for God?' },
      { id: 'sp_easier', text: 'What made it easier to maintain fellowship?' },
      { id: 'sp_interfered', text: 'What interfered with it?' },
      { id: 'sp_distant', text: 'How did I respond when I felt spiritually distant?' },
      { id: 'sp_authentic', text: 'What kind of spiritual routine felt authentic?' },
    ],
  },
  {
    id: 'discoveries',
    title: 'Personal discoveries',
    questions: [
      { id: 'pd_surprised', text: 'What surprised me about myself?' },
      { id: 'pd_understand', text: 'What am I beginning to understand about my behaviour?' },
      { id: 'pd_avoided', text: 'What did I consistently avoid?' },
      { id: 'pd_followthrough', text: 'What helped me follow through?' },
      { id: 'pd_professional', text: 'What needs professional support rather than another productivity system?' },
      { id: 'pd_carry', text: 'What do I want to carry into 2027?' },
    ],
  },
];

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const top = <T extends { label: string; count: number }>(xs: T[], k = 3) =>
  xs.slice(0, k).map((x) => `${x.label} (${x.count})`).join(', ');

/** Facts the review page shows beside each question, so answers rest on evidence. */
export function questionEvidence(ds: Dataset): Record<string, string> {
  const em = emotionalStats(ds);
  const ln = learningStats(ds);
  const sp = spiritualStats(ds);
  const e: Record<string, string> = {};
  e.em_mood = em.moodObservations ? `Moods recorded: ${top(em.moodDistribution, 4)}.` : 'No moods recorded in this period.';
  e.em_triggers = em.triggers.length ? `Most recorded triggers: ${top(em.triggers)}.` : 'No triggers recorded.';
  e.em_vulnerable = em.urges.length ? `Urges noticed: ${top(em.urges)}.` : 'No urges recorded.';
  e.em_helped = em.helpfulResponses.some((h) => h.helpful)
    ? `Rated helpful: ${em.helpfulResponses.filter((h) => h.helpful).slice(0, 3).map((h) => `${h.label} (${h.helpful}/${h.rated})`).join(', ')}.`
    : 'No responses have been rated helpful yet.';
  e.em_recovery = em.recoveryDurations.length ? `Recovery times: ${top(em.recoveryDurations, 5)}.` : 'No recovery times recorded.';
  e.em_early = `${plural(em.quickEntries, 'quick check-in')}, ${plural(em.pauseCount, 'PAUSE session')}, ${plural(em.detailedEntries, 'detailed entry')}.`.replace('entrys', 'entries');
  e.ln_sessions = `${ln.completed} of ${plural(ln.sessions, 'session')} marked completed · ${ln.minutes} minutes recorded.`;
  e.ln_subjects = ln.subjects.length ? `Most explored: ${top(ln.subjects)}.` : 'No sessions yet.';
  e.ln_lengths = ln.lengths.length ? ln.lengths.map((l) => `${l.label}: ${l.completed}/${l.sessions} completed`).join(' · ') : 'No sessions yet.';
  e.ln_concentration = ln.focusByPart.some((p) => p.n)
    ? ln.focusByPart.filter((p) => p.n).map((p) => `${p.label}: focus ${p.avg}/5 (n=${p.n})`).join(' · ')
    : 'No focus ratings yet.';
  e.ln_recall = `Active recall used in ${ln.recallUsed} of ${ln.sessions} sessions${ln.avgExplain !== null ? ` · ability to explain averaged ${ln.avgExplain}/5` : ''}.`;
  e.ln_deeper = ln.revision ? `${plural(ln.revision, 'session')} marked for revision.` : 'Nothing marked for revision yet.';
  e.sp_often = sp.daysLogged
    ? `Logged on ${plural(sp.daysLogged, 'day')}: dedicated fellowship ${sp.dedicatedDays}, brief prayer or Scripture ${sp.briefDays}, not yet ${sp.notYetDays}, private ${sp.privateDays}.`
    : 'Nothing logged here. That is fine.';
  return e;
}

/** Builds the 10-part planning summary. Only states what entries support. */
export function generateObservations(ds: Dataset, start: LocalDate, end: LocalDate): Record<SummaryKey, string> {
  const cov = coverage(ds, start, end);
  const em = emotionalStats(ds);
  const ln = learningStats(ds);
  const sp = spiritualStats(ds);
  const none = 'Not enough entries to say anything yet.';
  const small = (n: number) => (n < MIN.smallSample ? ` (small sample: ${n})` : '');

  const o = {} as Record<SummaryKey, string>;

  o.emotionalPatterns = em.moodObservations
    ? `Across ${cov.daysWithEntries} logged day(s), you recorded ${plural(em.moodObservations, 'mood')}${small(em.moodObservations)}. Most frequent: ${top(em.moodDistribution, 4)}. ` +
      `${em.pauseCount ? `You used PAUSE ${plural(em.pauseCount, 'time')}. ` : ''}${em.recoveryEntries ? `You logged ${plural(em.recoveryEntries, 'recovery entry')} after setbacks.`.replace('entrys', 'entries') : ''}`.trim()
    : none;

  o.commonTriggers = em.triggers.length ? `${top(em.triggers, 4)}${small(em.triggers.reduce((a, t) => a + t.count, 0))}.` : none;

  const helped = em.helpfulResponses.filter((h) => h.helpful > 0);
  o.recoveryStrategies = helped.length
    ? `Responses you rated as helping considerably or settling you: ${helped
        .slice(0, 4)
        .map((h) => `${h.label} (${h.helpful} of ${h.rated} rated uses)`)
        .join(', ')}.` +
      (em.recoveryDurations.length ? ` Recorded recovery times: ${top(em.recoveryDurations, 5)}.` : '')
    : em.responses.length
      ? `Responses you used: ${top(em.responses)}. None has been rated as clearly helpful yet.`
      : none;

  o.learningPatterns = ln.sessions
    ? `${plural(ln.sessions, 'session')} (${ln.completed} completed), ${ln.minutes} minutes in total${small(ln.sessions)}. ` +
      `Academic ${ln.byCategory[0].count} · Independent ${ln.byCategory[1].count}. ` +
      (ln.avgFocus !== null ? `Average focus ${ln.avgFocus}/5. ` : '') +
      (ln.focusByPart.filter((p) => p.n >= MIN.group).length >= 2
        ? `Focus by time of day: ${ln.focusByPart.filter((p) => p.n).map((p) => `${p.label.toLowerCase()} ${p.avg}/5 (n=${p.n})`).join(', ')}. `
        : '') +
      `Active recall was used in ${ln.recallUsed} session(s).`
    : none;

  o.learningDurations = ln.lengths.length
    ? ln.lengths.map((l) => `${l.label}: ${l.completed} of ${l.sessions} completed`).join('; ') + '.'
    : none;

  o.interests = ln.subjects.length
    ? `Most explored: ${ln.subjects.slice(0, 4).map((s) => `${s.label} (${plural(s.count, 'session')}${s.avgInterest !== null ? `, interest ${s.avgInterest}/5` : ''})`).join(', ')}.`
    : none;

  o.spiritual = sp.daysLogged
    ? `You logged this on ${plural(sp.daysLogged, 'day')}: dedicated fellowship on ${sp.dedicatedDays}, brief prayer or Scripture on ${sp.briefDays}. This is a record for reflection, not a score.`
    : 'Nothing logged here. That is fine; this area is yours to reflect on in your own words.';

  const notRecovered = em.recoveryDurations.find((r) => r.key === 'not_recovered')?.count ?? 0;
  const longRecovery = em.recoveryDurations.find((r) => r.key === 'gt60')?.count ?? 0;
  const supportBits: string[] = [];
  if (notRecovered) supportBits.push(`"Not recovered yet" was recorded ${plural(notRecovered, 'time')}`);
  if (longRecovery) supportBits.push(`recovery took more than an hour ${plural(longRecovery, 'time')}`);
  if (em.urges[0] && em.urges[0].count >= MIN.insight) supportBits.push(`the urge "${em.urges[0].label.toLowerCase()}" came up ${plural(em.urges[0].count, 'time')}`);
  o.support = supportBits.length
    ? `The data shows that ${supportBits.join('; ')}. These might be worth talking through with someone you trust or a professional. That is a decision for you, not a diagnosis.`
    : 'Nothing in the recorded data stands out here. Add your own view in the review answers.';

  const habits: string[] = [];
  if (em.quickEntries + em.pauseCount >= MIN.insight) habits.push('quick emotional check-ins and PAUSE');
  if (ln.recallUsed >= MIN.insight) habits.push('active recall at the end of learning sessions');
  if (cov.daysWithEntries >= Math.ceil(cov.totalDays / 2)) habits.push('logging on most days');
  if (sp.dedicatedDays + sp.briefDays >= MIN.insight) habits.push('a daily spiritual anchor');
  o.habits = habits.length ? `Practices that appear repeatedly in your entries: ${habits.join(', ')}.` : none;

  const exp: string[] = [];
  const ef = energyVsFocus(ds);
  if (ef.enough) exp.push('Test scheduling demanding study for times when your energy is usually higher, then compare focus ratings.');
  const ml = moodVsLearning(ds);
  if (ml.enough) exp.push('Try a short PAUSE or check-in before learning on harder days, and see whether engagement changes.');
  const bestLen = [...ln.lengths].filter((l) => l.sessions >= MIN.insight).sort((a, b) => b.completed / b.sessions - a.completed / a.sessions)[0];
  if (bestLen) exp.push(`Keep ${bestLen.length}-minute sessions as the default and test whether you can extend gradually.`);
  if (helped[0]) exp.push(`Make "${helped[0].label.toLowerCase()}" easier to reach when ${em.triggers[0] ? `"${em.triggers[0].label.toLowerCase()}" shows up` : 'difficult moments come'}.`);
  o.experiments = exp.length
    ? exp.map((x) => `• ${x}`).join('\n')
    : 'Not enough data to suggest specific experiments yet. Consider continuing the same simple logging in January.';

  return o;
}
