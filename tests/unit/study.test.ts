import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { currentWeek, mergePlan, nextStep, optionOrder, parseCheck, planProgress, selfCheck, topicProgress, validateWeek, weekTarget, checkPrompt, type StudyPlan, type StudyRecords } from '../../src/lib/study';
import type { StudyNote, StudyQuiz, StudyWeek } from '../../src/lib/types';

const file = JSON.parse(readFileSync('public/weeks/week-01_2027-01-04_to_2027-01-10.json', 'utf8'));
const planned = JSON.parse(readFileSync('public/weeks/plan.json', 'utf8'));
const week = validateWeek(file);
const plan: StudyPlan = { weeks: planned.weeks, files: { 1: week } };
const none: StudyRecords = { steps: [], quizzes: [], notes: [] };
const base = { createdAt: '', updatedAt: '', week: 1, localDate: '2027-01-04' };
const k = 'w01-time-value';
const quiz = (score: number, id = 'q'): StudyQuiz => ({ ...base, id, topicKey: k, score, total: 6, answers: [] });
const note = (check: StudyNote['check']): StudyNote => ({ ...base, id: 'n', topicKey: k, text: 'x', photos: [], check });
const steps = [{ ...base, id: k, done: [true, true, true] }];

describe('week files', () => {
  it('accepts the bundled week and rejects damaged ones with a clear reason', () => {
    expect(week.topics).toHaveLength(7);
    const broken = (fn: (w: StudyWeek) => void) => () => {
      const w = structuredClone(file);
      fn(w);
      validateWeek(w);
    };
    expect(() => validateWeek({ app: 'grounded' })).toThrow('not a Grounded week file');
    expect(broken((w) => (w.topics[0].questions[0].answer = 9))).toThrow('question');
    expect(broken((w) => (w.topics[0].learn[0].url = 'javascript:alert(1)'))).toThrow('study option');
    expect(broken((w) => (w.topics[1].id = w.topics[0].id))).toThrow('twice');
    expect(broken((w) => (w.start = '2027-02-31'))).toThrow('dates');
  });
  it('adds a week by hand without losing the others', () => {
    const two = { ...structuredClone(file), week: 2, start: '2027-01-11', end: '2027-01-17', label: 'Week 02' } as StudyWeek;
    const m = mergePlan(plan, [two]);
    expect(Object.keys(m.files)).toEqual(['1', '2']);
    expect(m.weeks).toHaveLength(12);
    expect(currentWeek(m, '2027-01-10')?.week).toBe(1);
    expect(currentWeek(m, '2027-01-11')?.week).toBe(2);
    expect(currentWeek(m, '2026-12-24')?.week).toBe(1);
  });
});

describe('progress and what to study next', () => {
  it('weights lessons 30, best test 40, checked notes 30', () => {
    const t = week.topics[0];
    expect(topicProgress(1, t, none).pct).toBe(0);
    expect(topicProgress(1, t, { steps, quizzes: [quiz(6), quiz(1, 'b')], notes: [note(null)] }).pct).toBe(85);
    expect(topicProgress(1, t, { steps, quizzes: [quiz(6)], notes: [note(selfCheck(t, []))] }).pct).toBe(100);
    expect(topicProgress(1, week.topics[1], { steps, quizzes: [quiz(6)], notes: [] }).pct).toBe(0);
  });
  it('sets no target before the start and never exceeds 100', () => {
    expect(weekTarget(week, '2027-01-03')).toBe(0);
    expect(weekTarget(week, '2027-01-10')).toBe(100);
    expect(planProgress(plan, none, '2026-12-24')).toEqual({ pct: 0, target: 0, topics: 84 });
    expect(planProgress(plan, none, '2028-01-01').target).toBe(100);
  });
  it('moves from lesson to test to notes, then to the next topic', () => {
    const d = '2027-01-04';
    expect(nextStep(week, none, 10, d)).toMatchObject({ view: 'learn', topic: { id: 'time-value' } });
    expect(nextStep(week, { ...none, steps }, 10, d)?.view).toBe('test');
    expect(nextStep(week, { ...none, steps }, 5, d)?.view).toBe('learn');
    expect(nextStep(week, { steps, quizzes: [quiz(3)], notes: [] }, 10, d)?.text).toContain('50%');
    expect(nextStep(week, { steps, quizzes: [quiz(5)], notes: [] }, 10, d)?.view).toBe('notes');
    expect(nextStep(week, { steps, quizzes: [quiz(5)], notes: [note(selfCheck(week.topics[0], []))] }, 10, d)?.topic.id).not.toBe('time-value');
  });
  it('shuffles answers, but keeps one attempt stable', () => {
    expect(optionOrder(4, 'a')).toEqual(optionOrder(4, 'a'));
    const first = Array.from({ length: 400 }, (_, i) => optionOrder(4, 's' + i)[0]);
    for (const o of [0, 1, 2, 3]) expect(first.filter((x) => x === o).length).toBeGreaterThan(60);
  });
});

describe('checking notes', () => {
  it('reads JSON with text around it, keeps plain text, refuses nothing', () => {
    const j = parseCheck('Here you go:\n```json\n{"score":140,"corrections":[{"wrote":"a","fix":"b"},null,{}],"missing":["m",3],"corrected":"c","next":"n"}\n```');
    expect(j).toEqual({ by: 'claude', score: 100, corrections: [{ wrote: 'a', fix: 'b', why: '' }], missing: ['m'], corrected: 'c', next: 'n' });
    expect(parseCheck('Use {braces} well')).toMatchObject({ score: null, corrected: 'Use {braces} well' });
    expect(() => parseCheck('  ')).toThrow('Paste');
  });
  it('only sends study material', () => {
    const p = checkPrompt(week.topics[0], { text: 'my words', photos: [] }, []);
    expect(p).toContain('my words');
    expect(p).toContain(week.topics[0].facts[0]);
    expect(p).not.toContain('photos of my');
  });
});

describe('existing data', () => {
  it('survives the update, and backups from before it still load', async () => {
    const old = new Dexie('grounded');
    old.version(1).stores({
      profile: 'id', checkIns: 'id, localDate, createdAt', emotionalEntries: 'id, localDate, timestamp, entryType', pauseSessions: 'id, localDate, timestamp',
      learningSessions: 'id, localDate, startTime, category, subject', eveningReflections: 'id, localDate', knowledgeItems: 'id, createdAt, sourceSessionId', reviews: 'id, generatedAt',
    });
    await old.table('profile').put({ id: 'me', name: 'Charis' });
    await old.table('checkIns').put({ id: 'c1', localDate: '2026-12-20', createdAt: 'x' });
    await old.table('knowledgeItems').put({ id: 'k1', createdAt: 'x', question: 'Why?' });
    old.close();
    const { db } = await import('../../src/lib/db');
    const { exportBundle, importBundle, validateBundle } = await import('../../src/lib/export');
    expect(await db.checkIns.get('c1')).toBeTruthy();
    expect((await db.profile.get('me'))?.name).toBe('Charis');
    await db.studyNotes.put(note(null));
    const b = validateBundle(JSON.parse(JSON.stringify(await exportBundle())));
    await importBundle(b, 'replace');
    expect(await db.studyNotes.count()).toBe(1);
    expect(await db.knowledgeItems.count()).toBe(1);
    await importBundle(validateBundle({ app: 'grounded', schemaVersion: 1, checkIns: [{ id: 'c2', localDate: '2026-12-21' }] }), 'merge');
    expect(await db.checkIns.count()).toBe(2);
    expect(await db.studyNotes.count()).toBe(1);
  });
});
