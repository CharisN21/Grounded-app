import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, FileJson, FileText, Printer, RefreshCw, Table2 } from 'lucide-react';
import { Button, Card, ConfirmButton, PageHeader, TextArea, toast } from '../components/ui';
import { coverage, emotionalStats, filterDataset, journeyCells, learningStats } from '../lib/insights';
import { CountUp, JourneyHeatmap, ProgressRing } from '../components/progress';
import { generateObservations, questionEvidence, REVIEW_SECTIONS, SUMMARY_SECTIONS } from '../lib/review';
import { useDataset } from '../lib/useDataset';
import { navigate, useProfile } from '../lib/hooks';
import { db } from '../lib/db';
import { experimentStatus, formatShortDate, nowTimestamp, toLocalDate } from '../lib/date';
import { checkInsCsv, download, emotionalCsv, exportBundle, learningCsv, reviewMarkdown } from '../lib/export';
import type { Review } from '../lib/types';

export default function ReviewPage() {
  const profile = useProfile();
  const raw = useDataset();
  const start = profile.experimentStartDate;
  const end = profile.experimentEndDate;
  const reviewId = `review-${start}-${end}`;
  const stored = useLiveQuery(() => db.reviews.get(reviewId).then((r) => r ?? null), [reviewId]);
  const st = experimentStatus(start, end, toLocalDate());

  const ds = useMemo(() => (raw ? filterDataset(raw, start, end) : undefined), [raw, start, end]);
  const cov = ds ? coverage(ds, start, end) : null;
  const evidence = useMemo(() => (ds ? questionEvidence(ds) : {}), [ds]);

  const [draft, setDraft] = useState<Review | null>(null);
  const loadedFor = useRef<string>('');

  // Load once per review id; afterwards local edits are the source of truth and autosave.
  useEffect(() => {
    if (!ds || !cov || stored === undefined || loadedFor.current === reviewId) return;
    const base: Review =
      stored ??
      ({
        id: reviewId,
        createdAt: nowTimestamp(),
        updatedAt: nowTimestamp(),
        generatedAt: nowTimestamp(),
        dateRange: { start, end },
        dataCoverage: { daysWithEntries: cov.daysWithEntries, totalDays: cov.totalDays },
        observations: generateObservations(ds, start, end),
        userInterpretations: {},
        nextSteps: '',
      } as Review);
    setDraft(base);
    loadedFor.current = reviewId;
  }, [ds, cov, stored, reviewId, start, end]);

  // Autosave edits
  useEffect(() => {
    if (!draft) return;
    const t = setTimeout(() => {
      void db.reviews.put({ ...draft, updatedAt: nowTimestamp() });
    }, 600);
    return () => clearTimeout(t);
  }, [draft]);

  if (!ds || !cov || !draft) return <PageHeader title="14-day review" />;

  const setAnswer = (id: string, v: string) => setDraft({ ...draft, userInterpretations: { ...draft.userInterpretations, [id]: v } });
  const setObs = (k: keyof Review['observations'], v: string) => setDraft({ ...draft, observations: { ...draft.observations, [k]: v } });
  const regenerate = () => {
    setDraft({
      ...draft,
      generatedAt: nowTimestamp(),
      dataCoverage: { daysWithEntries: cov.daysWithEntries, totalDays: cov.totalDays },
      observations: generateObservations(ds, start, end),
    });
    toast('Summary regenerated from your latest entries');
  };

  const lnStats = learningStats(ds);
  const emStats = emotionalStats(ds);
  const current: Review = { ...draft, dataCoverage: { daysWithEntries: cov.daysWithEntries, totalDays: cov.totalDays } };
  const md = () => reviewMarkdown({ name: profile.name, review: current, evidence });
  const stamp = toLocalDate();

  const exportJson = async () => download(`grounded-backup-${stamp}.json`, JSON.stringify(await exportBundle(), null, 2), 'application/json');
  const exportCsv = async (kind: 'checkins' | 'emotional' | 'learning') => {
    const b = await exportBundle();
    const content = kind === 'checkins' ? checkInsCsv(b) : kind === 'emotional' ? emotionalCsv(b) : learningCsv(b);
    download(`grounded-${kind}-${stamp}.csv`, content, 'text/csv;charset=utf-8');
  };

  return (
    <div>
      <div className="no-print">
        <PageHeader title="14-day review" subtitle={`${formatShortDate(start)} to ${formatShortDate(end)}`} />

        <section className="mb-8 grid gap-4 lg:grid-cols-[1fr_1.25fr]" aria-label="Your 14 days at a glance">
          <div className="rounded-[26px] bg-forest text-[#e9f2dc] p-5 sm:p-6 relative overflow-hidden anim-fade-up">
            <img src="./logo-mark.png" alt="" className="absolute -right-10 -bottom-10 size-48 rounded-full opacity-25" />
            <div className="relative flex items-center gap-5">
              <ProgressRing value={cov.daysWithEntries} max={cov.totalDays} size={112} stroke={10} label={`Entries on ${cov.daysWithEntries} of ${cov.totalDays} days`}>
                <div>
                  <div className="font-serif text-[28px] leading-none tabular-nums">{cov.daysWithEntries}</div>
                  <div className="text-[11px] opacity-70 mt-1">of {cov.totalDays}</div>
                </div>
              </ProgressRing>
              <div className="min-w-0">
                <p className="font-serif text-[22px] leading-snug" data-testid="review-coverage">
                  Entries recorded on {cov.daysWithEntries} of {cov.totalDays} days.
                </p>
                <p className="text-[13.5px] opacity-75 mt-1.5">
                  {st.phase === 'during' && `Day ${st.dayNumber}: you can start reflecting now. `}
                  {st.phase === 'before' && 'The experiment has not started yet. '}
                  Unlogged days are left out, never filled in. Answers save automatically.
                </p>
              </div>
            </div>
            <div className="relative grid grid-cols-3 gap-2 mt-5">
              {[
                { l: 'Learning min', v: lnStats.minutes },
                { l: 'Sessions', v: lnStats.sessions },
                { l: 'PAUSE', v: emStats.pauseCount },
              ].map((x) => (
                <div key={x.l} className="rounded-2xl bg-white/8 px-3 py-2.5">
                  <div className="font-serif text-[24px] leading-none tabular-nums">
                    <CountUp value={x.v} />
                  </div>
                  <div className="text-[11.5px] opacity-70 mt-1">{x.l}</div>
                </div>
              ))}
            </div>
          </div>
          <Card className="anim-fade-up">
            <h2 className="font-serif text-[20px] mb-3">The 14 days at a glance</h2>
            <JourneyHeatmap cells={journeyCells(ds, start, end)} compact onSelect={(d) => navigate(`/reflect?date=${d}`)} />
          </Card>
        </section>

        <div className="space-y-8">
          {REVIEW_SECTIONS.map((sec, si) => (
            <section key={sec.id} aria-labelledby={`sec-${sec.id}`}>
              <h2 id={`sec-${sec.id}`} className="font-serif text-[26px] mb-1 flex items-center gap-3">
                <span className="size-9 rounded-full bg-sky text-[#0f2416] grid place-items-center text-[17px]" aria-hidden>{String.fromCharCode(65 + si)}</span>
                <span className="sr-only">{String.fromCharCode(65 + si)}.</span> {sec.title}
              </h2>
              {sec.note && <p className="text-[14px] text-ink-3 mb-3">{sec.note}</p>}
              <Card className="space-y-6">
                {sec.questions.map((q) => (
                  <div key={q.id} className="space-y-2">
                    <label htmlFor={`q-${q.id}`} className="block text-[16px] font-medium">
                      {q.text}
                    </label>
                    {evidence[q.id] && <p className="text-[13.5px] text-ink-3 rounded-xl bg-surface-2/60 px-3 py-2">Data: {evidence[q.id]}</p>}
                    <TextArea id={`q-${q.id}`} value={draft.userInterpretations[q.id] ?? ''} onChange={(e) => setAnswer(q.id, e.target.value)} rows={2} placeholder="In your own words…" />
                  </div>
                ))}
              </Card>
            </section>
          ))}

          <section aria-labelledby="sec-summary">
            <div className="flex flex-wrap items-end justify-between gap-3 mb-1">
              <h2 id="sec-summary" className="font-serif text-[26px]">
                E. Planning summary for 2027
              </h2>
              <ConfirmButton onConfirm={regenerate} variant="secondary" confirmText="Replace edits? Tap again">
                <RefreshCw className="size-4" /> Regenerate from data
              </ConfirmButton>
            </div>
            <p className="text-[14px] text-ink-3 mb-3">
              Generated only from your entries, and yours to edit. Sections 1–9 are <strong className="font-medium text-ink-2">data-supported observations</strong>; section 10 holds{' '}
              <strong className="font-medium text-ink-2">ideas to test</strong>. Your own interpretations live in sections A–D above.
            </p>
            <Card className="space-y-6">
              {SUMMARY_SECTIONS.map((s, i) => (
                <div key={s.key} className="space-y-2">
                  <label htmlFor={`s-${s.key}`} className="flex items-baseline justify-between gap-2 text-[16px] font-medium">
                    <span>
                      {i + 1}. {s.title}
                    </span>
                    <span className="text-[12px] font-normal text-ink-3 shrink-0">{s.key === 'experiments' ? 'To be tested' : 'From data'}</span>
                  </label>
                  <TextArea id={`s-${s.key}`} value={draft.observations[s.key] ?? ''} onChange={(e) => setObs(s.key, e.target.value)} rows={s.key === 'experiments' ? 4 : 3} />
                </div>
              ))}
              <div className="space-y-2">
                <label htmlFor="next-steps" className="block text-[16px] font-medium">
                  My own next steps
                </label>
                <TextArea id="next-steps" value={draft.nextSteps} onChange={(e) => setDraft({ ...draft, nextSteps: e.target.value })} rows={3} placeholder="What I'll try first in January…" />
              </div>
              <p className="text-[12.5px] text-ink-3">Generated {draft.generatedAt.slice(0, 16).replace('T', ' at ')}</p>
            </Card>
          </section>

          <section aria-labelledby="sec-export">
            <h2 id="sec-export" className="font-serif text-[26px] mb-1">
              F. Export
            </h2>
            <p className="text-[14px] text-ink-3 mb-3">Your information is yours. These files are created on this device and are not sent anywhere.</p>
            <Card>
              <div className="grid gap-3 sm:grid-cols-2">
                <Button variant="secondary" onClick={() => download(`grounded-review-${stamp}.md`, md(), 'text/markdown;charset=utf-8')} data-testid="export-md">
                  <FileText className="size-4" /> Review as Markdown
                </Button>
                <Button variant="secondary" onClick={() => window.print()}>
                  <Printer className="size-4" /> Print or save as PDF
                </Button>
                <Button variant="secondary" onClick={exportJson} data-testid="export-json">
                  <FileJson className="size-4" /> Full JSON backup
                </Button>
                <Button variant="secondary" onClick={() => exportCsv('checkins')} data-testid="export-csv-checkins">
                  <Table2 className="size-4" /> Daily check-ins (CSV)
                </Button>
                <Button variant="secondary" onClick={() => exportCsv('emotional')} data-testid="export-csv-emotional">
                  <Table2 className="size-4" /> Emotional events (CSV)
                </Button>
                <Button variant="secondary" onClick={() => exportCsv('learning')} data-testid="export-csv-learning">
                  <Table2 className="size-4" /> Learning sessions (CSV)
                </Button>
              </div>
              <p className="text-[13px] text-ink-3 mt-4 flex gap-1.5">
                <Download className="size-3.5 mt-0.5 shrink-0" aria-hidden />
                The Markdown review is written to be pasted into an AI assistant or notes app when you build your 2027 plan. It separates data from your interpretations.
              </p>
            </Card>
          </section>
        </div>
      </div>

      <PrintableReview markdown={md()} />
    </div>
  );
}

/** Print-only rendering of the Markdown review, so "Save as PDF" gives a clean document. */
function PrintableReview({ markdown }: { markdown: string }) {
  const blocks = markdown.split('\n');
  return (
    <article className="print-only font-serif text-[11.5pt] leading-relaxed text-black">
      {blocks.map((line, i) => {
        const clean = line.replace(/\*\*(.+?)\*\*/g, '$1').replace(/<\/?small>/g, '').replace(/^_(.+)_$/, '$1').replace(/ {2}$/, '');
        if (line.startsWith('# ')) return <h1 key={i} className="text-[22pt] mb-2">{clean.slice(2)}</h1>;
        if (line.startsWith('## ')) return <h2 key={i} className="text-[15pt] mt-6 mb-2 border-b border-gray-300 pb-1">{clean.slice(3)}</h2>;
        if (line.startsWith('### ')) return <h3 key={i} className="text-[12.5pt] mt-4 mb-1 font-semibold">{clean.slice(4)}</h3>;
        if (line.startsWith('> ')) return <p key={i} className="italic text-gray-600 my-2">{clean.slice(2).replace(/\*/g, '')}</p>;
        if (line.startsWith('---')) return <hr key={i} className="my-4" />;
        if (!line.trim()) return <div key={i} className="h-1" />;
        const isQ = line.startsWith('**');
        const isData = line.startsWith('<small>');
        return (
          <p key={i} className={isQ ? 'font-semibold mt-2' : isData ? 'text-[9.5pt] text-gray-600 font-sans' : 'whitespace-pre-line'}>
            {clean}
          </p>
        );
      })}
    </article>
  );
}
