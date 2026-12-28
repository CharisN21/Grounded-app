import { useMemo, useState } from 'react';
import { BookOpen, Clock, Hand, Sparkles, Target } from 'lucide-react';
import { Card, EmptyState, PageHeader, Segmented } from '../components/ui';
import { BarList, ChartCard, Columns, CumulativeArea, DailyLearningBars, EnergyLine, IntensityScatter, PauseSlope, RatingsLine, SplitDonut, StatTile } from '../components/charts';
import { JourneyHeatmap, ProgressRing } from '../components/progress';
import { navigate } from '../lib/hooks';
import {
  coverage,
  emotionalStats,
  energyByMood,
  energySeries,
  energyVsFocus,
  filterDataset,
  insightCards,
  journeyCells,
  learningByDay,
  learningStats,
  pauseShifts,
  moodVsLearning,
  triggerResponseTable,
  type Comparison,
} from '../lib/insights';
import { useDataset } from '../lib/useDataset';
import { useProfile } from '../lib/hooks';
import { formatShortDate, toLocalDate } from '../lib/date';
import { addDays } from 'date-fns';

type Range = 'experiment' | 'week' | 'all';

export default function InsightsPage() {
  const profile = useProfile();
  const raw = useDataset();
  const [range, setRange] = useState<Range>('experiment');

  const { start, end } = useMemo(() => {
    const today = toLocalDate();
    if (range === 'week') return { start: toLocalDate(addDays(new Date(), -6)), end: today };
    if (range === 'all' && raw) {
      const dates = [...raw.checkIns, ...raw.emotional, ...raw.pauses, ...raw.learning, ...raw.evenings].map((r) => r.localDate).sort();
      return { start: dates[0] ?? today, end: dates[dates.length - 1] && dates[dates.length - 1] > today ? dates[dates.length - 1] : today };
    }
    return { start: profile.experimentStartDate, end: profile.experimentEndDate };
  }, [range, raw, profile.experimentStartDate, profile.experimentEndDate]);

  const ds = useMemo(() => (raw ? filterDataset(raw, start, end) : undefined), [raw, start, end]);
  if (!ds) return <PageHeader title="Insights" />;

  const cov = coverage(ds, start, end);
  const em = emotionalStats(ds);
  const ln = learningStats(ds);
  const energy = energySeries(ds, start, end);
  const cards = insightCards(ds);
  const triggerResp = triggerResponseTable(ds);
  const energyReadings = energy.reduce((a, d) => a + d.readings, 0);
  const nothing = cov.daysWithEntries === 0;
  const cells = journeyCells(ds, start, end);
  const byDay = learningByDay(ds, start, end);
  const shifts = pauseShifts(ds);
  const showJourney = cov.totalDays <= 62;

  return (
    <div>
      <PageHeader title="Insights" subtitle="Patterns from what you've recorded. Observations, not judgements." />
      <div className="flex flex-wrap items-center gap-3 mb-2">
        <Segmented<Range>
          label="Date range"
          value={range}
          onChange={setRange}
          options={[
            { value: 'experiment', label: '14-day experiment' },
            { value: 'week', label: 'Last 7 days' },
            { value: 'all', label: 'All time' },
          ]}
        />
      </div>
      <p className="text-[14px] text-ink-3 mb-6 tabular-nums" data-testid="coverage">
        {formatShortDate(start)} to {formatShortDate(end)} · entries recorded on {cov.daysWithEntries} of {cov.totalDays} days. Days without entries are simply unrecorded.
      </p>

      {nothing ? (
        <Card>
          <EmptyState icon={<Sparkles className="size-5" />} title="No entries in this range yet">
            Insights appear once you've logged a few check-ins or learning sessions. Nothing is guessed or filled in for you.
          </EmptyState>
        </Card>
      ) : (
        <div className="space-y-10">
          {/* Progress overview */}
          <section aria-labelledby="ov" className="grid gap-4 lg:grid-cols-[1.15fr_1fr] [&>*]:min-w-0">
            <h2 id="ov" className="sr-only">
              Progress overview
            </h2>
            <div className="rounded-[26px] bg-forest text-[#e9f2dc] p-5 sm:p-6 shadow-soft anim-fade-up relative overflow-hidden">
              <div className="absolute -right-10 -bottom-16 size-56 rounded-full bg-[#1f6b43]/40 blur-2xl" aria-hidden />
              <div className="relative flex items-center gap-5">
                <ProgressRing value={cov.daysWithEntries} max={cov.totalDays} size={118} stroke={11} label={`Entries on ${cov.daysWithEntries} of ${cov.totalDays} days`}>
                  <div>
                    <div className="font-serif text-[30px] leading-none tabular-nums">{cov.daysWithEntries}</div>
                    <div className="text-[11px] opacity-70 mt-1">of {cov.totalDays} days</div>
                  </div>
                </ProgressRing>
                <div className="min-w-0">
                  <p className="text-[12px] uppercase tracking-[0.12em] opacity-70 mb-1">Days with entries</p>
                  <p className="font-serif text-[21px] leading-snug">
                    Evidence collected on {cov.daysWithEntries} day{cov.daysWithEntries === 1 ? '' : 's'}.
                  </p>
                  <p className="text-[13px] opacity-70 mt-1.5">Gaps are simply unrecorded, never counted against you.</p>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <StatTile label="Learning minutes" value={ln.minutes} icon={<Clock />} sub={`${ln.sessions} session${ln.sessions === 1 ? '' : 's'}`} />
              <StatTile label="Completed as planned" value={ln.completed} icon={<Target />} sub={ln.sessions ? `of ${ln.sessions} sessions` : 'no sessions yet'} />
              <StatTile label="PAUSE used" value={em.pauseCount} icon={<Hand />} sub={shifts.rows.length ? `avg ${shifts.avgBefore} → ${shifts.avgAfter} intensity` : 'times you stopped'} />
              <StatTile label="Emotional logs" value={em.quickEntries + em.detailedEntries + em.recoveryEntries} icon={<BookOpen />} sub="check-ins & reflections" />
            </div>
          </section>

          {showJourney && (
            <ChartCard title="Your journey, day by day" n={cov.daysWithEntries} nLabel="logged days" note="Tap a logged day to open its entries.">
              <JourneyHeatmap cells={cells} onSelect={(d) => navigate(`/reflect?date=${d}`)} />
            </ChartCard>
          )}

          {/* Insight cards */}
          <section aria-labelledby="obs">
            <h2 id="obs" className="font-serif text-[24px] mb-3">
              Observations
            </h2>
            {cards.length ? (
              <div className="grid gap-3 md:grid-cols-2" data-testid="insight-cards">
                {cards.map((c, i) => (
                  <Card key={c.id} interactive className="p-5 pl-6 anim-fade-up relative overflow-hidden" style={{ animationDelay: `${i * 60}ms` }}>
                    <span className={`absolute left-0 top-5 bottom-5 w-1 rounded-r-full ${c.area === 'learning' ? 'bg-clay' : 'bg-sage'}`} aria-hidden />
                    <p className="text-[12px] uppercase tracking-[0.1em] text-ink-3 mb-1.5">{{ emotional: 'Emotional', learning: 'Learning', cross: 'Connection', spiritual: 'Anchor' }[c.area]}</p>
                    <p className="text-[16px] leading-relaxed">{c.text}</p>
                    <p className="text-[12.5px] text-ink-3 mt-2">{c.basis}</p>
                  </Card>
                ))}
              </div>
            ) : (
              <Card className="p-5">
                <p className="text-ink-2 text-[15px]" data-testid="no-insights">
                  Not enough repeated data for observations yet. A pattern needs to appear at least twice before it's mentioned here.
                </p>
              </Card>
            )}
          </section>

          {/* Emotional */}
          <section aria-labelledby="em-h">
            <h2 id="em-h" className="font-serif text-[24px] mb-3">
              Emotional trends
            </h2>
            <div className="grid gap-4 lg:grid-cols-2">
              <ChartCard title="Average energy by day" n={energyReadings} nLabel="energy readings" empty={!energyReadings} table={{ headers: ['Date', 'Avg energy', 'Readings'], rows: energy.map((d) => [d.localDate, d.energy, d.readings]) }} note="Gaps are days without an energy reading.">
                <EnergyLine data={energy} />
              </ChartCard>
              <ChartCard title="Mood distribution" n={em.moodObservations} nLabel="moods recorded" empty={!em.moodObservations} table={{ headers: ['Mood', 'Times'], rows: em.moodDistribution.map((m) => [m.label, m.count]) }} note="Includes morning check-ins, quick check-ins and PAUSE.">
                <BarList items={em.moodDistribution} />
              </ChartCard>
              <ChartCard
                title="Emotional intensity over time"
                n={em.intensityPoints.length}
                nLabel="rated episodes"
                empty={!em.intensityPoints.length}
                table={{ headers: ['Date', 'Intensity', 'Source'], rows: em.intensityPoints.map((p) => [p.localDate, p.intensity, p.source]) }}
              >
                <IntensityScatter data={em.intensityPoints} />
              </ChartCard>
              <ChartCard title="Most common triggers" n={em.triggers.reduce((a, t) => a + t.count, 0)} nLabel="trigger selections" empty={!em.triggers.length} table={{ headers: ['Trigger', 'Times'], rows: em.triggers.map((t) => [t.label, t.count]) }}>
                <BarList items={em.triggers.slice(0, 8)} />
              </ChartCard>
              <ChartCard title="Urges noticed" n={em.urges.reduce((a, t) => a + t.count, 0)} nLabel="selections" empty={!em.urges.length} emptyText="No urges recorded." note="Noticing an urge is information, not failure.">
                <BarList items={em.urges} secondary />
              </ChartCard>
              <ChartCard title="Responses used" n={em.responses.reduce((a, t) => a + t.count, 0)} nLabel="selections" empty={!em.responses.length}>
                <BarList items={em.responses} />
              </ChartCard>
              <ChartCard
                title="Responses you reported as helpful"
                n={em.helpfulResponses.reduce((a, h) => a + h.rated, 0)}
                nLabel="rated uses"
                empty={!em.helpfulResponses.length}
                emptyText="Rate how much a response helped (in PAUSE or a reflection) to see this."
                table={{ headers: ['Response', 'Rated helpful', 'Times rated'], rows: em.helpfulResponses.map((h) => [h.label, h.helpful, h.rated]) }}
                note="“Helpful” means you chose “helped considerably” or “fully settled”."
              >
                <BarList items={em.helpfulResponses.map((h) => ({ key: h.key, label: h.label, count: h.helpful, extra: `of ${h.rated}` }))} />
              </ChartCard>
              <ChartCard title="Reported recovery times" n={em.recoveryDurations.reduce((a, r) => a + r.count, 0)} nLabel="episodes" empty={!em.recoveryDurations.length} table={{ headers: ['Recovery time', 'Episodes'], rows: em.recoveryDurationsOrdered.map((r) => [r.label, r.count]) }}>
                <Columns items={em.recoveryDurationsOrdered} />
              </ChartCard>
              <ChartCard
                title="Before and after PAUSE"
                n={shifts.rows.length}
                nLabel="PAUSE sessions with both ratings"
                empty={!shifts.rows.length}
                emptyText="Rate intensity at the start and end of a PAUSE to see this."
                table={{ headers: ['Date', 'Before', 'After'], rows: shifts.rows.map((r) => [r.localDate, r.before, r.after]) }}
                note="Self-reported. PAUSE doesn't always settle a feeling, and that's okay."
              >
                <PauseSlope rows={shifts.rows} avgBefore={shifts.avgBefore} avgAfter={shifts.avgAfter} />
              </ChartCard>
            </div>
          </section>

          {/* Learning */}
          <section aria-labelledby="ln-h">
            <h2 id="ln-h" className="font-serif text-[24px] mb-3">
              Learning trends
            </h2>
            <div className="grid gap-4 lg:grid-cols-2">
              <ChartCard title="Learning progression" n={ln.sessions} nLabel="sessions" empty={!ln.sessions} emptyText="Your progression curve starts with your first session." table={{ headers: ['Date', 'Minutes', 'Running total'], rows: byDay.map((d) => [d.localDate, d.total, d.cumulative]) }} note="Running total of minutes. A flat step is a day off, nothing more.">
                <CumulativeArea data={byDay} />
              </ChartCard>
              <ChartCard title="Minutes per day" n={ln.sessions} nLabel="sessions" empty={!ln.sessions} table={{ headers: ['Date', 'Academic', 'Independent'], rows: byDay.map((d) => [d.localDate, d.academic, d.independent]) }}>
                <DailyLearningBars data={byDay} />
              </ChartCard>
              <ChartCard title="Academic vs independent" n={ln.sessions} nLabel="sessions" empty={!ln.sessions} table={{ headers: ['Stream', 'Sessions', 'Minutes'], rows: ln.byCategory.map((c) => [c.label, c.count, c.minutes]) }}>
                <SplitDonut a={{ label: 'Academic', value: ln.byCategory[0].minutes }} b={{ label: 'Independent', value: ln.byCategory[1].minutes }} centerLabel="minutes" />
              </ChartCard>
              <ChartCard title="Averages across sessions" n={ln.sessions} nLabel="sessions" empty={!ln.sessions}>
                <div className="flex flex-wrap justify-around gap-4 py-2">
                  {[
                    { label: 'Focus', v: ln.avgFocus },
                    { label: 'Interest', v: ln.avgInterest },
                    { label: 'Explain from memory', v: ln.avgExplain },
                  ].map((x) => (
                    <div key={x.label} className="flex flex-col items-center gap-2">
                      <ProgressRing value={x.v ?? 0} max={5} size={92} stroke={9} label={`${x.label}: ${x.v ?? 'not rated'} of 5`}>
                        <span className="font-serif text-[22px] tabular-nums">{x.v ?? '—'}</span>
                      </ProgressRing>
                      <span className="text-[13px] text-ink-2 text-center max-w-[96px] leading-tight">{x.label}</span>
                    </div>
                  ))}
                </div>
              </ChartCard>
              <ChartCard title="Most explored subjects" n={ln.sessions} nLabel="sessions" empty={!ln.subjects.length} table={{ headers: ['Subject', 'Sessions', 'Minutes', 'Avg interest'], rows: ln.subjects.map((s) => [s.label, s.count, s.minutes, s.avgInterest]) }}>
                <BarList items={ln.subjects.slice(0, 8).map((s) => ({ key: s.key, label: s.label, count: s.count, extra: `${s.minutes} min` }))} />
              </ChartCard>
              <ChartCard
                title="Focus and natural interest"
                n={ln.ratingSeries.filter((r) => r.focus !== null || r.interest !== null).length}
                nLabel="rated sessions"
                empty={!ln.ratingSeries.some((r) => r.focus !== null || r.interest !== null)}
                table={{ headers: ['#', 'Date', 'Subject', 'Focus', 'Interest'], rows: ln.ratingSeries.map((r) => [r.n, r.localDate, r.subject, r.focus, r.interest]) }}
              >
                <RatingsLine data={ln.ratingSeries} />
              </ChartCard>
              <ChartCard title="Completion by session length" n={ln.sessions} nLabel="sessions" empty={!ln.lengths.length} table={{ headers: ['Planned', 'Sessions', 'Completed'], rows: ln.lengths.map((l) => [l.label, l.sessions, l.completed]) }} note="An unfinished session is still a session. This only shows which lengths fit you.">
                <BarList items={ln.lengths.map((l) => ({ key: String(l.length), label: l.label, count: l.completed, extra: `of ${l.sessions} completed` }))} max={Math.max(1, ...ln.lengths.map((l) => l.sessions))} />
              </ChartCard>
            </div>
          </section>

          {/* Cross patterns */}
          <section aria-labelledby="cx-h">
            <h2 id="cx-h" className="font-serif text-[24px] mb-1">
              Exploring connections
            </h2>
            <p className="text-[14px] text-ink-3 mb-4">These show things that happened together. They don't show that one caused the other.</p>
            <div className="grid gap-4 lg:grid-cols-2">
              <ComparisonCard title="Energy and mood" c={energyByMood(ds)} unit="avg energy" />
              <ComparisonCard title="Energy and learning focus" c={energyVsFocus(ds)} unit="avg focus" />
              <ComparisonCard title="How you arrived and learning engagement" c={moodVsLearning(ds)} unit="avg engagement" />
              <ChartCard title="Triggers and the responses you chose" n={triggerResp.reduce((a, t) => a + t.total, 0)} nLabel="pairs" empty={!triggerResp.length} emptyText="Appears once you record a trigger together with a response.">
                <ul className="space-y-3">
                  {triggerResp.slice(0, 6).map((t) => (
                    <li key={t.trigger} className="text-[14.5px]">
                      <div className="font-medium">{t.trigger}</div>
                      <div className="text-ink-2">{t.actions.map((a) => `${a.label} (${a.n})`).join(' · ')}</div>
                    </li>
                  ))}
                </ul>
              </ChartCard>
              <ChartCard
                title="Recovery approaches and outcomes"
                n={em.helpfulResponses.reduce((a, h) => a + h.rated, 0)}
                nLabel="rated uses"
                empty={!em.helpfulResponses.length}
                emptyText="Appears once you rate outcomes in PAUSE or a reflection."
                className="lg:col-span-2"
              >
                <div className="overflow-x-auto">
                  <table className="w-full text-[14px]">
                    <thead>
                      <tr className="text-left text-ink-3">
                        <th className="font-medium py-1.5 pr-3">Approach</th>
                        <th className="font-medium py-1.5 pr-3">Times rated</th>
                        <th className="font-medium py-1.5 pr-3">Helped considerably or settled</th>
                      </tr>
                    </thead>
                    <tbody>
                      {em.helpfulResponses.map((h) => (
                        <tr key={h.key} className="border-t border-line/60">
                          <td className="py-1.5 pr-3">{h.label}</td>
                          <td className="py-1.5 pr-3 tabular-nums">{h.rated}</td>
                          <td className="py-1.5 pr-3 tabular-nums">
                            {h.helpful}
                            {h.rated < 3 && <span className="text-ink-3"> · small sample</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </ChartCard>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function ComparisonCard({ title, c, unit }: { title: string; c: Comparison; unit: string }) {
  const n = c.rows.reduce((a, r) => a + r.n, 0);
  return (
    <ChartCard title={title} n={n} nLabel="observations">
      {c.enough ? (
        <>
          <p className="text-[15px] leading-relaxed mb-4">{c.sentence}</p>
          <BarList items={c.rows.filter((r) => r.value !== null).map((r) => ({ key: r.label, label: r.label, count: r.value!, extra: `${unit}, n=${r.n}` }))} max={5} />
        </>
      ) : (
        <p className="text-[14.5px] text-ink-3" data-testid="insufficient">
          Not enough data yet. {c.reason}
        </p>
      )}
    </ChartCard>
  );
}
