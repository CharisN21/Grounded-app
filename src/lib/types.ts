import type { LocalDate } from './date';

/**
 * Every record carries a stable id, a local calendar date and audit timestamps.
 * `module` is a namespace so later modules (physical, attention, relationships,
 * career, knowledge) can share generic views such as the timeline and exports.
 */
export interface BaseRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupportPlan {
  trustedName: string;
  trustedContact: string;
  professionalName: string;
  professionalContact: string;
  notes: string;
}

export interface UserProfile extends BaseRecord {
  name: string;
  timezone: string; // zone recorded when the profile was created / last opened
  experimentStartDate: LocalDate;
  experimentEndDate: LocalDate;
  theme: 'system' | 'light' | 'dark';
  checkInTime: string; // "HH:mm" or ''
  remindersEnabled: boolean;
  customAcademic: string[];
  customIndependent: string[];
  support: SupportPlan;
  sync: { enabled: boolean; provider: 'none' | 'supabase'; note?: string };
  /** Times for the calendar alerts on the phone. Missing until first changed. */
  calendar?: import('./calendar').CalendarPrefs;
}

export interface DailyCheckIn extends BaseRecord {
  localDate: LocalDate;
  timestamp: string;
  mood: string | null;
  energy: number | null; // 1–5
  intention: string | null;
  intentionNotes: string;
  spiritualityStatus: string | null;
  spiritualityNotes: string;
}

export type EmotionalEntryType = 'quick' | 'detailed' | 'recovery';

export interface EmotionalEntry extends BaseRecord {
  localDate: LocalDate;
  timestamp: string;
  entryType: EmotionalEntryType;
  emotion: string | null; // mood value
  energy: number | null;
  intensity: number | null; // 1–5
  triggerCategories: string[];
  triggerNote: string;
  whatHappened: string;
  feelings: string;
  thoughts: string;
  urgeCategories: string[];
  urgeNote: string;
  response: string; // how I responded
  responseActions: string[]; // structured alternatives used (shared with PAUSE list)
  healthierResponse: string;
  need: string;
  recoveryDuration: string | null;
  responseEffectiveness: string | null;
  reflection: string;
  recoveryNotes: string; // recovery flow: protective change, repair, resume action
  protectiveChange: string;
  repairNeeded: string | null; // 'no' | 'maybe' | 'yes' | null
  resumeAction: string;
  comment: string;
  draft?: boolean;
}

export interface PauseSession extends BaseRecord {
  localDate: LocalDate;
  timestamp: string;
  trigger: string | null;
  triggerNote: string;
  emotion: string | null;
  feelingNote: string;
  whatHappened: string;
  escaping: string;
  need: string;
  intensityBefore: number | null;
  urge: string | null;
  selectedGroundingExercise: string | null;
  selectedAlternativeAction: string[];
  alternativeNote: string;
  intensityAfter: number | null;
  recoveryStatus: string | null;
  recoveryDuration: string | null;
  followUpAction: string;
  notes: string;
  completedStage: number; // 0..5, lets an interrupted PAUSE still be kept
}

export interface LearningSession extends BaseRecord {
  localDate: LocalDate;
  startTime: string;
  endTime: string | null;
  category: 'academic' | 'independent';
  subject: string;
  topic: string; // what am I learning?
  question: string;
  resource: string;
  plannedMinutes: number;
  duration: number; // minutes actually focused
  focusRating: number | null;
  naturalInterestRating: number | null;
  difficultyRating: number | null;
  energyBefore: number | null;
  energyAfter: number | null;
  explainRating: number | null; // ability to explain from memory, 1–5
  learningSummary: string; // three things I learned
  recallExplanation: string;
  example: string;
  unansweredQuestion: string;
  followUpQuestions: string[];
  markedForRevision: boolean;
  completed: boolean;
}

export interface EveningReflection extends BaseRecord {
  localDate: LocalDate;
  timestamp: string;
  trigger: string;
  response: string;
  lesson: string;
  gratitude: string;
  tomorrowIntention: string;
}

export interface KnowledgeItem extends BaseRecord {
  question: string;
  answer: string;
  concepts: string[];
  linkedIds: string[];
  sourceSessionId: string | null;
  markedForRevision: boolean;
}

export type SummaryKey =
  | 'emotionalPatterns'
  | 'commonTriggers'
  | 'recoveryStrategies'
  | 'learningPatterns'
  | 'learningDurations'
  | 'interests'
  | 'spiritual'
  | 'support'
  | 'habits'
  | 'experiments';

export interface Review extends BaseRecord {
  generatedAt: string;
  dateRange: { start: LocalDate; end: LocalDate };
  dataCoverage: { daysWithEntries: number; totalDays: number };
  /** Data-supported observations, editable. */
  observations: Record<SummaryKey, string>;
  /** Answers to the guided review questions, in the user's own words. */
  userInterpretations: Record<string, string>;
  /** Recommendations that still need testing. */
  nextSteps: string;
}

// ───────────────────────────── weekly study ─────────────────────────────

export type StudyStream = 'academic' | 'independent';

export interface StudyTopic {
  id: string;
  stream: StudyStream;
  subject: string;
  title: string;
  goal: string;
  day: LocalDate;
  steps: { title: string; text: string; task: string }[];
  learn: { way: string; tool: string; where: string; min: number; do: string; url?: string; prompt?: string }[];
  facts: string[];
  sources: { name: string; url: string }[];
  /** `answer` is an index into options; options are shuffled on screen. */
  questions: { level: string; step: number; q: string; options: string[]; answer: number; why: string }[];
  /** Detailed guide for a deep dive. Weeks without one get a simpler guide made from the topic. */
  deep?: DeepGuide;
}

export interface DeepBlock {
  title: string;
  aim: string;
  read: { name: string; look: string; url?: string }[];
  do: string;
  /** Open questions, each with the points a good answer has. */
  check: { kind: string; q: string; points: string[] }[];
}

export interface DeepWriting {
  kind: string; // Memo, Essay, Short paper…
  title: string;
  reader: string;
  brief: string;
  outline: string[];
  words: string;
  checklist: string[];
}

export interface DeepGuide {
  question: string;
  blocks: DeepBlock[];
  write: DeepWriting[];
}

export type DeepPhaseKind = 'learn' | 'test' | 'write' | 'check' | 'break' | 'wrap';

export interface DeepPhase {
  kind: DeepPhaseKind;
  min: number;
  round: number; // 1-based; 0 for the wrap-up
  block?: number; // learn and test: index into guide.blocks
  stage?: string; // write: what this round of writing is for
}

export interface DeepDive extends BaseRecord {
  topicKey: string; // '' for a topic of your own
  week: number; // 0 for a topic of your own
  localDate: LocalDate;
  title: string;
  stream: StudyStream;
  subject: string;
  guide: DeepGuide;
  totalMinutes: number;
  phases: DeepPhase[];
  at: number;
  spentMs: number[]; // per phase
  notes: Record<number, string>; // by block
  answers: Record<number, { text: string; shown: boolean; points: boolean[] }[]>; // by block
  writing: number; // index into guide.write
  draft: string;
  ticks: boolean[]; // writing checklist
  takeaway: string;
  next: string;
  check: NoteCheck | null;
  finished: boolean;
}

export interface StudyWeek {
  format: 'grounded-study-week';
  version: number;
  week: number;
  start: LocalDate;
  end: LocalDate;
  label: string;
  theme: string;
  topics: StudyTopic[];
}

export interface PlannedWeek {
  week: number;
  start: LocalDate;
  end: LocalDate;
  label: string;
  theme: string;
  topics: { title: string; subject: string; stream: StudyStream }[];
  file?: string;
}

/** A week file the user added by hand. */
export interface StudyWeekRecord extends BaseRecord {
  week: number;
  data: StudyWeek;
}

export interface StudySteps extends BaseRecord {
  week: number;
  done: boolean[];
}

export interface StudyQuiz extends BaseRecord {
  topicKey: string;
  week: number;
  localDate: LocalDate;
  score: number;
  total: number;
  answers: number[];
}

export interface NoteCheck {
  by: 'self' | 'claude';
  score: number | null;
  corrections: { wrote: string; fix: string; why: string }[];
  missing: string[];
  corrected: string;
  next: string;
}

export interface StudyNote extends BaseRecord {
  topicKey: string;
  week: number;
  localDate: LocalDate;
  text: string;
  photos: string[]; // JPEG data URLs, kept on this device
  check: NoteCheck | null;
}

export interface StudySource extends BaseRecord {
  week: number;
  topic: string; // exact topic title, or '' for the whole week
  title: string;
  url: string;
  text: string;
}

export interface DataBundle {
  app: 'grounded';
  schemaVersion: number;
  exportedAt: string;
  profile: UserProfile | null;
  checkIns: DailyCheckIn[];
  emotionalEntries: EmotionalEntry[];
  pauseSessions: PauseSession[];
  learningSessions: LearningSession[];
  eveningReflections: EveningReflection[];
  knowledgeItems: KnowledgeItem[];
  reviews: Review[];
  studyWeeks: StudyWeekRecord[];
  studySteps: StudySteps[];
  studyQuizzes: StudyQuiz[];
  studyNotes: StudyNote[];
  studySources: StudySource[];
  deepDives: DeepDive[];
}
