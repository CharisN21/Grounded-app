import { describe, expect, it } from 'vitest';
import { coverage, emotionalStats, energySeries, energyVsFocus, filterDataset, insightCards, learningStats, type Dataset } from '../../src/lib/insights';
import { generateObservations } from '../../src/lib/review';
import { emptyCheckIn, emptyEmotional, emptyLearning, emptyPause } from '../../src/lib/factories';

const meta = (i: number) => ({ id: `id${i}`, createdAt: `2026-12-18T08:0${i % 10}:00.000+03:00`, updatedAt: `2026-12-18T08:0${i % 10}:00.000+03:00` });
const empty: Dataset = { checkIns: [], emotional: [], pauses: [], learning: [], evenings: [] };

describe('empty data', () => {
  it('produces no insight cards and no invented observations', () => {
    expect(insightCards(empty)).toEqual([]);
    const obs = generateObservations(empty, '2026-12-18', '2026-12-31');
    expect(obs.emotionalPatterns).toMatch(/Not enough/);
    expect(obs.learningPatterns).toMatch(/Not enough/);
    expect(obs.spiritual).toMatch(/Nothing logged/);
  });
  it('coverage counts zero days and keeps all 14 days in range', () => {
    expect(coverage(empty, '2026-12-18', '2026-12-31')).toMatchObject({ daysWithEntries: 0, totalDays: 14 });
  });
  it('missing days are gaps (null), not zeros', () => {
    const ds: Dataset = { ...empty, checkIns: [{ ...emptyCheckIn('2026-12-19'), ...meta(1), energy: 4 }] };
    const s = energySeries(ds, '2026-12-18', '2026-12-20');
    expect(s.map((x) => x.energy)).toEqual([null, 4, null]);
  });
});

describe('thresholds', () => {
  it('a single occurrence is not called a pattern', () => {
    const ds: Dataset = { ...empty, emotional: [{ ...emptyEmotional('quick', '2026-12-18'), ...meta(1), triggerCategories: ['academic'] }] };
    expect(insightCards(ds).find((c) => c.id === 'trigger')).toBeUndefined();
    const two: Dataset = { ...ds, emotional: [...ds.emotional, { ...emptyEmotional('quick', '2026-12-19'), ...meta(2), triggerCategories: ['academic'] }] };
    expect(insightCards(two).find((c) => c.id === 'trigger')?.text).toContain('Academic disappointment');
  });
  it('energy/focus comparison reports insufficient data with a reason', () => {
    const ds: Dataset = { ...empty, learning: [{ ...emptyLearning('2026-12-18'), ...meta(1), energyBefore: 5, focusRating: 5 }] };
    const c = energyVsFocus(ds);
    expect(c.enough).toBe(false);
    expect(c.reason).toMatch(/Needs/);
  });
  it('comparison language is correlational, never causal', () => {
    const mk = (i: number, e: number, f: number) => ({ ...emptyLearning('2026-12-18'), ...meta(i), energyBefore: e, focusRating: f });
    const ds: Dataset = { ...empty, learning: [mk(1, 5, 5), mk(2, 4, 4), mk(3, 1, 2), mk(4, 2, 2)] };
    const c = energyVsFocus(ds);
    expect(c.enough).toBe(true);
    expect(c.sentence).not.toMatch(/caus|because|led to/i);
  });
});

describe('aggregations', () => {
  it('counts helpful responses only from rated outcomes', () => {
    const ds: Dataset = {
      ...empty,
      pauses: [
        { ...emptyPause('2026-12-18'), ...meta(1), selectedAlternativeAction: ['walk'], recoveryStatus: 'settled' },
        { ...emptyPause('2026-12-19'), ...meta(2), selectedAlternativeAction: ['walk'], recoveryStatus: 'little' },
        { ...emptyPause('2026-12-20'), ...meta(3), selectedAlternativeAction: ['pray'], recoveryStatus: null },
      ],
    };
    const em = emotionalStats(ds);
    expect(em.helpfulResponses).toEqual([expect.objectContaining({ key: 'walk', rated: 2, helpful: 1 })]);
    expect(em.responses.find((r) => r.key === 'pray')?.count).toBe(1);
  });
  it('supports multiple learning sessions on one day', () => {
    const ds: Dataset = {
      ...empty,
      learning: [
        { ...emptyLearning('2026-12-18'), ...meta(1), category: 'academic', duration: 10, completed: true, plannedMinutes: 10 },
        { ...emptyLearning('2026-12-18'), ...meta(2), category: 'independent', duration: 20, completed: false, plannedMinutes: 30 },
      ],
    };
    const ln = learningStats(ds);
    expect(ln.sessions).toBe(2);
    expect(ln.minutes).toBe(30);
    expect(ln.completed).toBe(1);
  });
  it('filters by date range and ignores drafts', () => {
    const ds: Dataset = {
      ...empty,
      emotional: [
        { ...emptyEmotional('quick', '2026-12-10'), ...meta(1) },
        { ...emptyEmotional('quick', '2026-12-20'), ...meta(2) },
        { ...emptyEmotional('detailed', '2026-12-21'), ...meta(3), draft: true },
      ],
    };
    expect(filterDataset(ds, '2026-12-18', '2026-12-31').emotional).toHaveLength(1);
  });
});
