import Dexie, { type Table } from 'dexie';
import type {
  BaseRecord,
  DailyCheckIn,
  DeepDive,
  EmotionalEntry,
  EveningReflection,
  KnowledgeItem,
  LearningSession,
  PauseSession,
  Review,
  StudyNote,
  StudyQuiz,
  StudySource,
  StudySteps,
  StudyWeekRecord,
  UserProfile,
} from './types';
import { deviceTimeZone, nowTimestamp } from './date';

/**
 * Two physically separate IndexedDB databases:
 *   grounded       – Charis's real entries
 *   grounded-demo  – optional sample data
 * They never share a table, so demo data can never mix with real records.
 */
export const MODE_KEY = 'grounded:mode';
export type AppMode = 'real' | 'demo';

export function currentMode(): AppMode {
  try {
    return localStorage.getItem(MODE_KEY) === 'demo' ? 'demo' : 'real';
  } catch {
    return 'real';
  }
}

export const SCHEMA_VERSION = 3;

export class GroundedDB extends Dexie {
  profile!: Table<UserProfile, string>;
  checkIns!: Table<DailyCheckIn, string>;
  emotionalEntries!: Table<EmotionalEntry, string>;
  pauseSessions!: Table<PauseSession, string>;
  learningSessions!: Table<LearningSession, string>;
  eveningReflections!: Table<EveningReflection, string>;
  knowledgeItems!: Table<KnowledgeItem, string>;
  reviews!: Table<Review, string>;
  studyWeeks!: Table<StudyWeekRecord, string>;
  studySteps!: Table<StudySteps, string>;
  studyQuizzes!: Table<StudyQuiz, string>;
  studyNotes!: Table<StudyNote, string>;
  studySources!: Table<StudySource, string>;
  deepDives!: Table<DeepDive, string>;

  constructor(name: string) {
    super(name);
    // Add future modules as new tables in a new version() block; existing data stays.
    this.version(1).stores({
      profile: 'id',
      checkIns: 'id, localDate, createdAt',
      emotionalEntries: 'id, localDate, timestamp, entryType',
      pauseSessions: 'id, localDate, timestamp',
      learningSessions: 'id, localDate, startTime, category, subject',
      eveningReflections: 'id, localDate',
      knowledgeItems: 'id, createdAt, sourceSessionId',
      reviews: 'id, generatedAt',
    });
    // Weekly study. New tables only, so every existing entry stays as it was.
    this.version(2).stores({
      studyWeeks: 'id, week',
      studySteps: 'id, week',
      studyQuizzes: 'id, topicKey, week, createdAt',
      studyNotes: 'id, topicKey, week, createdAt',
      studySources: 'id, week, createdAt',
    });
    // Deep dives. One new table; nothing else changes.
    this.version(3).stores({ deepDives: 'id, topicKey, week, createdAt' });
  }
}

export const mode: AppMode = currentMode();
export const db = new GroundedDB(mode === 'demo' ? 'grounded-demo' : 'grounded');

export const DATA_TABLES = [
  'checkIns',
  'emotionalEntries',
  'pauseSessions',
  'learningSessions',
  'eveningReflections',
  'knowledgeItems',
  'reviews',
  'studyWeeks',
  'studySteps',
  'studyQuizzes',
  'studyNotes',
  'studySources',
  'deepDives',
] as const;
export type DataTableName = (typeof DATA_TABLES)[number];

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

export const PROFILE_ID = 'me';

export function defaultProfile(): UserProfile {
  const ts = nowTimestamp();
  return {
    id: PROFILE_ID,
    name: 'Charis',
    timezone: deviceTimeZone(),
    experimentStartDate: '2026-12-18',
    experimentEndDate: '2026-12-31',
    theme: 'system',
    checkInTime: '',
    remindersEnabled: false,
    customAcademic: [],
    customIndependent: [],
    support: { trustedName: '', trustedContact: '', professionalName: '', professionalContact: '', notes: '' },
    sync: { enabled: false, provider: 'none' },
    createdAt: ts,
    updatedAt: ts,
  };
}

export async function ensureProfile(): Promise<UserProfile> {
  const existing = await db.profile.get(PROFILE_ID);
  if (existing) return { ...defaultProfile(), ...existing, support: { ...defaultProfile().support, ...existing.support } };
  const p = defaultProfile();
  await db.profile.put(p);
  return p;
}

export async function updateProfile(patch: Partial<UserProfile>): Promise<void> {
  const p = await ensureProfile();
  await db.profile.put({ ...p, ...patch, updatedAt: nowTimestamp() });
}

/** Generic create / update helpers so every module stamps records the same way. */
export async function saveRecord<T extends BaseRecord>(
  table: Table<T, string>,
  data: Omit<T, 'id' | 'createdAt' | 'updatedAt'> & Partial<BaseRecord>,
): Promise<T> {
  const ts = nowTimestamp();
  const rec = {
    ...data,
    id: data.id ?? newId(),
    createdAt: data.createdAt ?? ts,
    updatedAt: ts,
  } as T;
  await table.put(rec);
  return rec;
}

export async function patchRecord<T extends BaseRecord>(table: Table<T, string>, id: string, patch: Partial<T>): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await table.update(id, { ...patch, updatedAt: nowTimestamp() } as any);
}

export async function deleteAllData(): Promise<void> {
  await db.transaction('rw', [db.profile, ...DATA_TABLES.map((t) => db[t])], async () => {
    await Promise.all([db.profile.clear(), ...DATA_TABLES.map((t) => db[t].clear())]);
  });
}
