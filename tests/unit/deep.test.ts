import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blocksToDo, buildPhases, deepScore, diveMarkdown, doneBlocks, focusMinutes, guideFromTitle, guideFromTopic, guidePrompt, isDeepGuide, parseGuide, roundsOf, writingPrompt } from '../../src/lib/deep';
import { validateWeek } from '../../src/lib/study';
import type { DeepDive } from '../../src/lib/types';

const file = JSON.parse(readFileSync('public/weeks/week-01_2027-01-04_to_2027-01-10.json', 'utf8'));
const week = validateWeek(file);
const guide = week.topics[0].deep!;
const phases = buildPhases(180, 45, 10, [0, 1, 2, 3]);
const dive = (x: Partial<DeepDive> = {}): DeepDive => ({
  id: 'd', createdAt: '', updatedAt: '', topicKey: 'w01-time-value', week: 1, localDate: '2027-01-04', title: 'T', stream: 'academic', subject: 'S', guide, totalMinutes: 180, phases,
  at: phases.length - 1, spentMs: phases.map(() => 0), notes: {}, answers: {}, writing: 0, draft: '', ticks: [], takeaway: '', next: '', check: null, finished: true, ...x,
});

describe('the shape of a deep dive', () => {
  it('turns three hours into learn, test, break, repeated, with writing at the end', () => {
    expect(phases.map((p) => p.kind)).toEqual(['learn', 'test', 'break', 'learn', 'test', 'break', 'write', 'check', 'break', 'wrap']);
    expect(phases[0].min + phases[1].min).toBe(45);
    expect(phases[2].min).toBe(10);
  });
  it('uses exactly the time asked for, for every length, burst and break', () => {
    for (let total = 60; total <= 720; total += 15)
      for (const burst of [30, 45])
        for (const rest of [5, 10, 15])
          for (const todo of [[0], [2, 3], [0, 1, 2, 3]]) {
            const p = buildPhases(total, burst, rest, todo);
            expect(p.reduce((n, x) => n + x.min, 0), `${total}/${burst}/${rest}`).toBe(total);
            expect(p.every((x) => x.min >= 0)).toBe(true);
            expect(p.filter((x) => x.kind === 'learn').every((x) => todo.includes(x.block!))).toBe(true);
            expect(p.at(-1)!.kind).toBe('wrap');
            if (roundsOf(p) > 1) expect(p.some((x) => x.kind === 'write')).toBe(true);
          }
  });
  it('starts the next dive with the parts not yet tested, then refreshes them all', () => {
    const answers = { 0: [{ text: 'x', shown: true, points: [true] }], 1: [{ text: '', shown: false, points: [] }] };
    expect([...doneBlocks('w01-time-value', [dive({ answers })])]).toEqual([0]);
    expect([...doneBlocks('w01-averages', [dive({ answers })])]).toEqual([]);
    expect(blocksToDo(guide, new Set([0]))).toEqual([1, 2, 3]);
    expect(blocksToDo(guide, new Set([0, 1, 2, 3]))).toEqual([0, 1, 2, 3]);
  });
  it('counts focus without breaks, and ignores an app left open overnight', () => {
    const spentMs = phases.map((p) => p.min * 60000);
    expect(focusMinutes(dive({ spentMs }))).toBe(180 - 30);
    spentMs[0] = 9 * 3600000;
    expect(focusMinutes(dive({ spentMs }))).toBe(150 + 15);
  });
  it('scores only the questions that were checked', () => {
    expect(deepScore(dive())).toBeNull();
    expect(deepScore(dive({ answers: { 0: [{ text: '', shown: true, points: [true, false] }, { text: 'x', shown: false, points: [false, false] }] } }))).toBe(50);
  });
});

describe('guides', () => {
  it('has a full guide for every topic in week 1', () => {
    for (const t of week.topics) {
      expect(isDeepGuide(t.deep), t.title).toBe(true);
      expect(t.deep!.blocks).toHaveLength(4);
      expect(t.deep!.write.map((w) => w.kind)).toEqual(['Memo', 'Essay', 'Short paper']);
      expect(t.deep!.blocks[3].check.some((c) => c.kind === 'Scenario')).toBe(true);
    }
  });
  it('makes a usable guide for weeks without one, and for any topic of your own', () => {
    for (const t of week.topics) expect(isDeepGuide(guideFromTopic({ ...t, deep: undefined })), t.title).toBe(true);
    expect(isDeepGuide(guideFromTopic({ ...week.topics[0], learn: [], sources: [], questions: [], facts: [] }))).toBe(true);
    expect(isDeepGuide(guideFromTitle('Credit scoring'))).toBe(true);
  });
  it('refuses a week whose guide is damaged or has an unsafe link', () => {
    const w = structuredClone(file);
    w.topics[0].deep.blocks[0].read[0].url = 'javascript:alert(1)';
    expect(() => validateWeek(w)).toThrow('deep dive guide');
    const old = structuredClone(file);
    for (const t of old.topics) delete t.deep;
    expect(validateWeek(old).topics).toHaveLength(7);
  });
  it('reads a guide from Claude and drops unsafe links', () => {
    const g = structuredClone(guide);
    g.blocks[0].read[0].url = 'https://';
    g.blocks[0].read[1].url = 'javascript:alert(1)';
    const out = parseGuide('Here it is:\n```json\n' + JSON.stringify(g) + '\n```');
    expect(out.blocks[0].read.map((r) => r.url)).toEqual([undefined, undefined]);
    expect(() => parseGuide('sorry')).toThrow('not a complete guide');
    expect(() => parseGuide('{"question":"x","blocks":{}}')).toThrow('missing a part');
  });
  it('puts only the study task in requests and the download', () => {
    const d = dive({ draft: 'Take Offer A.', notes: { 0: 'my note' }, answers: { 0: [{ text: 'mine', shown: true, points: [true, false, true, true] }] }, takeaway: 'rates matter' });
    expect(writingPrompt(d, ['a fact'])).toContain('Take Offer A.');
    expect(guidePrompt('Bonds', '')).toContain('Bonds');
    const md = diveMarkdown(d);
    for (const x of ['my note', 'mine', 'Take Offer A.', 'rates matter', guide.blocks[0].check[0].points[1]]) expect(md).toContain(x);
  });
});

describe('storage', () => {
  it('upgrades a version 2 database without changing what is in it', async () => {
    const old = new Dexie('grounded');
    old.version(1).stores({ profile: 'id', checkIns: 'id, localDate, createdAt', emotionalEntries: 'id, localDate, timestamp, entryType', pauseSessions: 'id, localDate, timestamp', learningSessions: 'id, localDate, startTime, category, subject', eveningReflections: 'id, localDate', knowledgeItems: 'id, createdAt, sourceSessionId', reviews: 'id, generatedAt' });
    old.version(2).stores({ studyWeeks: 'id, week', studySteps: 'id, week', studyQuizzes: 'id, topicKey, week, createdAt', studyNotes: 'id, topicKey, week, createdAt', studySources: 'id, week, createdAt' });
    await old.table('checkIns').put({ id: 'c', localDate: '2026-12-20', createdAt: 'x' });
    await old.table('studyNotes').put({ id: 'n', topicKey: 'k', week: 1, createdAt: 'x', text: 'kept' });
    old.close();
    const { db } = await import('../../src/lib/db');
    const { exportBundle, importBundle, validateBundle } = await import('../../src/lib/export');
    expect(await db.checkIns.count()).toBe(1);
    expect((await db.studyNotes.get('n'))?.text).toBe('kept');
    await db.deepDives.put(dive({ draft: 'saved' }));
    const b = validateBundle(JSON.parse(JSON.stringify(await exportBundle())));
    await importBundle(b, 'replace');
    expect((await db.deepDives.get('d'))?.draft).toBe('saved');
    const { deepDives: _, ...v2 } = b;
    expect(validateBundle({ ...v2, schemaVersion: 2 }).deepDives).toEqual([]);
  });
});
