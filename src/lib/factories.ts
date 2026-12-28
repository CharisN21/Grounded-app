import { nowTimestamp, toLocalDate, type LocalDate } from './date';
import type { DailyCheckIn, EmotionalEntry, EveningReflection, KnowledgeItem, LearningSession, PauseSession } from './types';

type New<T> = Omit<T, 'id' | 'createdAt' | 'updatedAt'>;

/** Timestamp for an entry: now, or noon-of-that-day placeholder for retrospective entries. */
export function timestampFor(localDate: LocalDate): string {
  const now = new Date();
  if (localDate === toLocalDate(now)) return nowTimestamp(now);
  const [y, m, d] = localDate.split('-').map(Number);
  return nowTimestamp(new Date(y, m - 1, d, now.getHours(), now.getMinutes()));
}

export const emptyCheckIn = (localDate: LocalDate = toLocalDate()): New<DailyCheckIn> => ({
  localDate,
  timestamp: timestampFor(localDate),
  mood: null,
  energy: null,
  intention: null,
  intentionNotes: '',
  spiritualityStatus: null,
  spiritualityNotes: '',
});

export const emptyEmotional = (entryType: EmotionalEntry['entryType'], localDate: LocalDate = toLocalDate()): New<EmotionalEntry> => ({
  localDate,
  timestamp: timestampFor(localDate),
  entryType,
  emotion: null,
  energy: null,
  intensity: null,
  triggerCategories: [],
  triggerNote: '',
  whatHappened: '',
  feelings: '',
  thoughts: '',
  urgeCategories: [],
  urgeNote: '',
  response: '',
  responseActions: [],
  healthierResponse: '',
  need: '',
  recoveryDuration: null,
  responseEffectiveness: null,
  reflection: '',
  recoveryNotes: '',
  protectiveChange: '',
  repairNeeded: null,
  resumeAction: '',
  comment: '',
});

export const emptyPause = (localDate: LocalDate = toLocalDate()): New<PauseSession> => ({
  localDate,
  timestamp: timestampFor(localDate),
  trigger: null,
  triggerNote: '',
  emotion: null,
  feelingNote: '',
  whatHappened: '',
  escaping: '',
  need: '',
  intensityBefore: null,
  urge: null,
  selectedGroundingExercise: null,
  selectedAlternativeAction: [],
  alternativeNote: '',
  intensityAfter: null,
  recoveryStatus: null,
  recoveryDuration: null,
  followUpAction: '',
  notes: '',
  completedStage: 0,
});

export const emptyLearning = (localDate: LocalDate = toLocalDate()): New<LearningSession> => ({
  localDate,
  startTime: timestampFor(localDate),
  endTime: null,
  category: 'independent',
  subject: '',
  topic: '',
  question: '',
  resource: '',
  plannedMinutes: 10,
  duration: 0,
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
  completed: false,
});

export const emptyEvening = (localDate: LocalDate = toLocalDate()): New<EveningReflection> => ({
  localDate,
  timestamp: timestampFor(localDate),
  trigger: '',
  response: '',
  lesson: '',
  gratitude: '',
  tomorrowIntention: '',
});

export const emptyKnowledge = (): New<KnowledgeItem> => ({
  question: '',
  answer: '',
  concepts: [],
  linkedIds: [],
  sourceSessionId: null,
  markedForRevision: false,
});

/** If the user moved an entry to another day, keep its timestamp on that day too. */
export function alignTimestamp<T extends { localDate: LocalDate; timestamp: string }>(r: T): T {
  return r.timestamp.slice(0, 10) === r.localDate ? r : { ...r, timestamp: timestampFor(r.localDate) };
}
