/**
 * Optional sample data. Only ever written to the separate "grounded-demo"
 * IndexedDB database (see db.ts). Real entries are never touched.
 */
import { addDays } from 'date-fns';
import { db, deleteAllData, defaultProfile, mode, newId } from './db';
import { nowTimestamp, parseLocalDate, toLocalDate } from './date';
import { emptyCheckIn, emptyEmotional, emptyEvening, emptyLearning, emptyPause } from './factories';

function at(localDate: string, h: number, m = 0) {
  const d = parseLocalDate(localDate);
  d.setHours(h, m, 0, 0);
  return nowTimestamp(d);
}

// small deterministic PRNG so the demo looks the same every time
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

export async function seedDemo(): Promise<void> {
  if (mode !== 'demo') throw new Error('Demo data can only be created in demo mode.');
  await deleteAllData();
  const r = rng(7);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  // The demo covers the 14 days ending today, so every chart has something to show.
  const today = new Date();
  const profile = {
    ...defaultProfile(),
    name: 'Charis (demo)',
    experimentStartDate: toLocalDate(addDays(today, -13)),
    experimentEndDate: toLocalDate(today),
  };
  await db.profile.put(profile);
  const start = parseLocalDate(profile.experimentStartDate);
  const meta = (ts: string) => ({ id: newId(), createdAt: ts, updatedAt: ts });

  for (let i = 0; i < 14; i++) {
    const date = toLocalDate(addDays(start, i));
    if (date > toLocalDate()) break; // never create "future" entries
    if (i === 4 || i === 9) continue; // realistic gaps: unlogged days stay unlogged
    const energy = 2 + Math.floor(r() * 4);
    const mood = energy >= 4 ? pick(['good', 'okay', 'good']) : pick(['tired', 'low', 'anxious', 'okay', 'restless']);
    const ts = at(date, 7, 10 + i);
    await db.checkIns.put({
      ...emptyCheckIn(date),
      ...meta(ts),
      timestamp: ts,
      mood,
      energy,
      intention: pick(['focus', 'patience', 'rest', 'gratitude', 'discipline']),
      spiritualityStatus: pick(['dedicated', 'brief', 'brief', 'not_yet', 'dedicated']),
      spiritualityNotes: i % 5 === 0 ? 'Read a Psalm before leaving the room.' : '',
    });

    if (r() > 0.35) {
      const ets = at(date, 13 + Math.floor(r() * 6));
      await db.emotionalEntries.put({
        ...emptyEmotional('quick', date),
        ...meta(ets),
        timestamp: ets,
        emotion: pick(['anxious', 'restless', 'frustrated', 'lonely', 'tired']),
        energy: Math.max(1, energy - 1),
        intensity: 2 + Math.floor(r() * 3),
        triggerCategories: [pick(['academic', 'comparison', 'social_media', 'unstructured', 'fatigue', 'loneliness'])],
        responseActions: [pick(['walk', 'pray', 'call', 'journal'])],
        responseEffectiveness: pick(['little', 'considerably', 'settled']),
      });
    }

    if (i % 3 === 1) {
      const pts = at(date, 21, 30);
      await db.pauseSessions.put({
        ...emptyPause(date),
        ...meta(pts),
        timestamp: pts,
        trigger: pick(['unstructured', 'social_media', 'loneliness', 'comparison']),
        emotion: pick(['restless', 'lonely', 'overwhelmed']),
        intensityBefore: 4,
        urge: pick(['scrolling', 'withdrawing', 'overthinking']),
        selectedGroundingExercise: 'breathing',
        selectedAlternativeAction: [pick(['walk', 'pray', 'shower', 'call'])],
        intensityAfter: 2,
        recoveryStatus: pick(['considerably', 'settled', 'little']),
        recoveryDuration: pick(['lt10', '10_30', '10_30']),
        followUpAction: 'Make tea and read two pages.',
        completedStage: 5,
      });
    }

    const sessions = r() > 0.25 ? 1 + Math.floor(r() * 2) : 0;
    for (let s = 0; s < sessions; s++) {
      const academic = r() > 0.55;
      const planned = pick([5, 10, 10, 20, 30]);
      const hour = pick([9, 10, 15, 20]);
      const startTs = at(date, hour, 5);
      const completed = planned <= 10 ? r() > 0.15 : r() > 0.5;
      const before = Math.max(1, Math.min(5, energy + (r() > 0.5 ? 0 : -1)));
      const focus = Math.max(1, Math.min(5, before + (r() > 0.6 ? 1 : 0) - (planned >= 30 ? 1 : 0)));
      const subject = academic ? pick(['Econometrics', 'Financial Mathematics', 'Statistics']) : pick(['Economics', 'History', 'Economics', 'Philosophy']);
      await db.learningSessions.put({
        ...emptyLearning(date),
        ...meta(startTs),
        startTime: startTs,
        endTime: at(date, hour, 5 + planned),
        category: academic ? 'academic' : 'independent',
        subject,
        topic: subject === 'Economics' ? 'Why interest rates move bond prices' : subject === 'History' ? 'The Bretton Woods system' : `${subject} revision`,
        question: subject === 'Economics' ? 'Why do bond prices fall when rates rise?' : '',
        resource: pick(['Lecture notes', 'YouTube lecture', 'Textbook chapter', 'Podcast']),
        plannedMinutes: planned,
        duration: completed ? planned : Math.max(2, Math.floor(planned * 0.6)),
        completed,
        energyBefore: before,
        energyAfter: Math.max(1, before - (planned >= 20 ? 1 : 0)),
        focusRating: focus,
        naturalInterestRating: academic ? 2 + Math.floor(r() * 3) : 3 + Math.floor(r() * 3),
        difficultyRating: academic ? 3 + Math.floor(r() * 3) : 2 + Math.floor(r() * 2),
        explainRating: completed ? 3 + Math.floor(r() * 3) : 2,
        learningSummary: completed ? 'Prices and yields move inversely\nDuration measures sensitivity\nLonger maturities move more' : '',
        recallExplanation: completed ? 'A fixed coupon is worth less when new bonds pay more.' : '',
      });
    }

    if (r() > 0.4) {
      const ts2 = at(date, 22, 15);
      await db.eveningReflections.put({
        ...emptyEvening(date),
        ...meta(ts2),
        timestamp: ts2,
        lesson: pick(['Short sessions are easier to start.', 'A walk helped more than I expected.', 'I compare myself less when I stay off my phone after 9.']),
        gratitude: pick(['A good conversation with my sister.', 'Finishing the assignment draft.', 'Quiet morning prayer.']),
        tomorrowIntention: pick(['Start with 10 minutes of statistics.', 'Walk before lunch.', 'Call a friend.']),
      });
    }
  }

  const k1 = newId();
  const k2 = newId();
  const kts = nowTimestamp();
  await db.knowledgeItems.bulkPut([
    { id: k1, createdAt: kts, updatedAt: kts, question: 'Why do interest rate changes affect bond prices?', answer: 'Existing fixed coupons become less attractive when new bonds pay more, so their price falls until the yield matches.', concepts: ['Interest rates', 'Duration', 'Fixed income', 'Monetary policy'], linkedIds: [k2], sourceSessionId: null, markedForRevision: true },
    { id: k2, createdAt: kts, updatedAt: kts, question: 'What made Bretton Woods collapse?', answer: '', concepts: ['Monetary policy', 'Exchange rates', 'Gold standard'], linkedIds: [k1], sourceSessionId: null, markedForRevision: false },
  ]);
}
