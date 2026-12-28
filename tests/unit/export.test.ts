import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { db, saveRecord, deleteAllData } from '../../src/lib/db';
import { emptyCheckIn, emptyLearning } from '../../src/lib/factories';
import { checkInsCsv, exportBundle, importBundle, learningCsv, toCsv, validateBundle } from '../../src/lib/export';

describe('csv', () => {
  it('escapes quotes, commas, newlines and formula injection', () => {
    const csv = toCsv([{ a: 'He said "hi", ok', b: 'line1\nline2', c: '=SUM(A1)' }], ['a', 'b', 'c']);
    expect(csv).toBe('a,b,c\r\n"He said ""hi"", ok","line1\nline2",\'=SUM(A1)');
  });
});

describe('database + backup round trip', () => {
  it('saves several records per day, exports and restores them', async () => {
    await deleteAllData();
    await saveRecord(db.checkIns, { ...emptyCheckIn('2026-12-18'), mood: 'good', energy: 4, spiritualityStatus: 'brief' });
    await saveRecord(db.learningSessions, { ...emptyLearning('2026-12-18'), subject: 'Statistics', topic: 'Variance, "spread"', duration: 10 });
    await saveRecord(db.learningSessions, { ...emptyLearning('2026-12-18'), subject: 'History', duration: 5 });
    const bundle = await exportBundle();
    expect(bundle.learningSessions).toHaveLength(2);

    const csv = checkInsCsv(bundle);
    expect(csv.split('\r\n')[1]).toMatch(/^2026-12-18,.*,Good,4,.*Brief prayer or Scripture/);
    expect(learningCsv(bundle)).toContain('"Variance, ""spread"""');

    const json = JSON.parse(JSON.stringify(bundle));
    await deleteAllData();
    expect(await db.learningSessions.count()).toBe(0);
    const res = await importBundle(validateBundle(json), 'merge');
    expect(res.tables.learningSessions).toBe(2);
    expect(await db.checkIns.count()).toBe(1);

    // merging the same backup again does not duplicate (stable ids)
    await importBundle(validateBundle(json), 'merge');
    expect(await db.learningSessions.count()).toBe(2);
  });
  it('rejects files that are not Grounded backups', () => {
    expect(() => validateBundle({ foo: 1 })).toThrow(/not a Grounded backup/);
    expect(() => validateBundle({ app: 'grounded', schemaVersion: 1, checkIns: [{ id: 'x', localDate: '2026-13-01' }] })).toThrow(/invalid date/);
  });
});
