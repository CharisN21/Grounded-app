import { useEffect, useId, useState, type ReactNode } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts';
import { CountUp, GrowBar } from './progress';
import { Info } from 'lucide-react';
import { Card, cn } from './ui';
import { MIN } from '../lib/insights';
import { formatShortDate } from '../lib/date';

/** Card wrapper: title, sample size, an "early data" note, and a table view for every chart. */
export function ChartCard({ title, n, nLabel = 'entries', children, table, empty, emptyText, note, className }: {
  title: string;
  n: number;
  nLabel?: string;
  children: ReactNode;
  table?: { headers: string[]; rows: (string | number | null)[][] };
  empty?: boolean;
  emptyText?: string;
  note?: ReactNode;
  className?: string;
}) {
  const [showTable, setShowTable] = useState(false);
  const id = useId();
  return (
    <Card className={cn('p-5 anim-fade-up min-w-0', className)} aria-labelledby={id}>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <h3 id={id} className="font-medium text-[16px]">
            {title}
          </h3>
          <p className="text-[12.5px] text-ink-3 tabular-nums">
            Based on {n} {nLabel}
            {n > 0 && n < MIN.smallSample && ' · early data, interpret gently'}
          </p>
        </div>
        {table && !empty && (
          <button onClick={() => setShowTable(!showTable)} className="text-[12.5px] text-ink-2 underline underline-offset-2 shrink-0" aria-pressed={showTable}>
            {showTable ? 'Chart' : 'Table'}
          </button>
        )}
      </div>
      {empty ? (
        <p className="text-[14.5px] text-ink-3 py-6 text-center">{emptyText ?? 'Nothing recorded yet for this view.'}</p>
      ) : showTable && table ? (
        <div className="overflow-x-auto">
          <table className="w-full text-[14px]">
            <thead>
              <tr className="text-left text-ink-3">
                {table.headers.map((h) => (
                  <th key={h} className="font-medium py-1.5 pr-3">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i} className="border-t border-line/60">
                  {r.map((c, j) => (
                    <td key={j} className="py-1.5 pr-3 tabular-nums">
                      {c ?? '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
      {note && (
        <p className="mt-3 text-[12.5px] text-ink-3 flex gap-1.5">
          <Info className="size-3.5 shrink-0 mt-0.5" aria-hidden />
          <span>{note}</span>
        </p>
      )}
    </Card>
  );
}

/** Horizontal bars in plain HTML: readable on phones, values always visible as text. */
export function BarList({ items, max, unit = '', secondary }: { items: { key: string; label: string; count: number; extra?: string }[]; max?: number; unit?: string; secondary?: boolean }) {
  const m = max ?? Math.max(1, ...items.map((i) => i.count));
  return (
    <ul className="space-y-2.5">
      {items.map((i) => (
        <li key={i.key}>
          <div className="flex items-baseline justify-between gap-3 text-[14px] mb-1">
            <span className="text-ink truncate">{i.label}</span>
            <span className="text-ink-2 tabular-nums shrink-0">
              {i.count}
              {unit}
              {i.extra && <span className="text-ink-3"> · {i.extra}</span>}
            </span>
          </div>
          <GrowBar pct={(i.count / m) * 100} color={secondary ? 'var(--chart-2)' : 'var(--chart-1)'} />
        </li>
      ))}
    </ul>
  );
}

const axisProps = { stroke: 'var(--ink-3)', tick: { fill: 'var(--ink-3)', fontSize: 12 }, tickLine: false, axisLine: false } as const;

function TooltipBox({ children }: { children: ReactNode }) {
  return <div className="rounded-xl bg-surface border border-line shadow-soft px-3 py-2 text-[13px]">{children}</div>;
}

/** Energy per day as a soft area. Days without readings are gaps, never zero. */
export function EnergyLine({ data }: { data: { localDate: string; energy: number | null; readings: number }[] }) {
  return (
    <div className="h-56 -ml-3" role="img" aria-label="Area chart of average energy by day. Use the Table button for values.">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="energyFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey="localDate" {...axisProps} tickFormatter={(d: string) => d.slice(8)} interval="preserveStartEnd" minTickGap={14} />
          <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} width={28} {...axisProps} />
          <Tooltip
            cursor={{ stroke: 'var(--ink-3)', strokeDasharray: '3 3' }}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <TooltipBox>
                  <div className="text-ink-3">{formatShortDate(payload[0].payload.localDate)}</div>
                  <div>{payload[0].payload.energy === null ? 'Not logged' : `Energy ${payload[0].payload.energy}/5 (${payload[0].payload.readings} reading${payload[0].payload.readings === 1 ? '' : 's'})`}</div>
                </TooltipBox>
              ) : null
            }
          />
          <Area type="monotone" dataKey="energy" stroke="var(--chart-1)" strokeWidth={2.5} fill="url(#energyFill)" dot={{ r: 4, fill: 'var(--chart-1)', stroke: 'var(--surface)', strokeWidth: 2 }} activeDot={{ r: 6 }} connectNulls={false} animationDuration={900} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function IntensityScatter({ data }: { data: { localDate: string; timestamp: string; intensity: number; source: string }[] }) {
  const pts = data.map((d, i) => ({ ...d, i: i + 1 }));
  return (
    <div className="h-52 -ml-3" role="img" aria-label="Scatter chart of emotional intensity for each logged episode, in time order. Use the Table button for values.">
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey="i" type="number" domain={[0.5, Math.max(1.5, pts.length + 0.5)]} allowDecimals={false} {...axisProps} tickFormatter={(i: number) => (pts[i - 1] ? pts[i - 1].localDate.slice(8) : '')} />
          <YAxis dataKey="intensity" type="number" domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} width={28} {...axisProps} />
          <ZAxis range={[70, 70]} />
          <Tooltip
            cursor={false}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <TooltipBox>
                  <div className="text-ink-3">{formatShortDate(payload[0].payload.localDate)}</div>
                  <div>
                    Intensity {payload[0].payload.intensity}/5 · {payload[0].payload.source === 'pause' ? 'PAUSE' : payload[0].payload.source}
                  </div>
                </TooltipBox>
              ) : null
            }
          />
          <Scatter data={pts} fill="var(--chart-1)" stroke="var(--surface)" strokeWidth={2} animationDuration={700} />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Focus (solid, circles) and interest (dashed, squares) per session: shape + dash + legend, never colour alone. */
export function RatingsLine({ data }: { data: { n: number; localDate: string; subject: string; focus: number | null; interest: number | null }[] }) {
  const Square = (props: { cx?: number; cy?: number }) =>
    props.cx === undefined || props.cy === undefined ? null : <rect x={props.cx - 4} y={props.cy - 4} width={8} height={8} rx={1.5} fill="var(--chart-2)" stroke="var(--surface)" strokeWidth={1.5} />;
  return (
    <>
      <div className="flex gap-4 text-[13px] text-ink-2 mb-2" aria-hidden>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={{ background: 'var(--chart-1)' }} /> Focus
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-[2px]" style={{ background: 'var(--chart-2)' }} /> Natural interest
        </span>
      </div>
      <div className="h-52 -ml-3" role="img" aria-label="Line chart of focus and natural interest ratings for each learning session. Use the Table button for values.">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
            <XAxis dataKey="n" {...axisProps} tickFormatter={(n: number) => `#${n}`} minTickGap={14} />
            <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} width={28} {...axisProps} />
            <Tooltip
              cursor={{ stroke: 'var(--ink-3)', strokeDasharray: '3 3' }}
              content={({ active, payload }) =>
                active && payload?.length ? (
                  <TooltipBox>
                    <div className="text-ink-3">
                      Session #{payload[0].payload.n} · {formatShortDate(payload[0].payload.localDate)}
                    </div>
                    {payload[0].payload.subject && <div className="text-ink-2">{payload[0].payload.subject}</div>}
                    <div>Focus {payload[0].payload.focus ?? '—'}/5</div>
                    <div>Interest {payload[0].payload.interest ?? '—'}/5</div>
                  </TooltipBox>
                ) : null
              }
            />
            <Line type="monotone" dataKey="focus" name="Focus" stroke="var(--chart-1)" strokeWidth={2} dot={{ r: 4, fill: 'var(--chart-1)', stroke: 'var(--surface)', strokeWidth: 2 }} connectNulls animationDuration={900} />
            <Line type="monotone" dataKey="interest" name="Natural interest" stroke="var(--chart-2)" strokeWidth={2} strokeDasharray="5 4" dot={<Square />} connectNulls animationDuration={900} animationBegin={150} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

export function StatTile({ label, value, sub, decimals = 0, icon }: { label: string; value: number | null; sub?: ReactNode; decimals?: number; icon?: ReactNode }) {
  return (
    <div className="lift rounded-[24px] bg-surface border border-line/60 shadow-soft p-4">
      <div className="flex items-center justify-between text-[12.5px] text-ink-3 mb-1.5">
        {label}
        {icon && <span className="text-sage [&>svg]:size-4" aria-hidden>{icon}</span>}
      </div>
      <div className="font-serif text-[32px] leading-none tabular-nums">{value === null ? '—' : <CountUp value={value} decimals={decimals} />}</div>
      {sub && <div className="text-[12.5px] text-ink-3 mt-1.5">{sub}</div>}
    </div>
  );
}

const dayTick = (d: string) => d.slice(8);

/** Learning minutes per day, stacked by stream. Legend + direct totals keep identity off colour alone. */
export function DailyLearningBars({ data }: { data: { localDate: string; academic: number; independent: number; total: number }[] }) {
  return (
    <>
      <SeriesLegend a="Academic" b="Independent" />
      <div className="h-52 -ml-3" role="img" aria-label="Stacked column chart of learning minutes per day, academic and independent. Use the Table button for values.">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barCategoryGap="22%">
            <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
            <XAxis dataKey="localDate" {...axisProps} tickFormatter={dayTick} interval="preserveStartEnd" minTickGap={10} />
            <YAxis width={32} allowDecimals={false} {...axisProps} />
            <Tooltip
              cursor={{ fill: 'var(--surface-2)', opacity: 0.6 }}
              content={({ active, payload }) =>
                active && payload?.length ? (
                  <TooltipBox>
                    <div className="text-ink-3">{formatShortDate(payload[0].payload.localDate)}</div>
                    {payload[0].payload.total ? (
                      <>
                        <div>Academic {payload[0].payload.academic} min</div>
                        <div>Independent {payload[0].payload.independent} min</div>
                      </>
                    ) : (
                      <div>No learning logged</div>
                    )}
                  </TooltipBox>
                ) : null
              }
            />
            <Bar dataKey="academic" stackId="m" fill="var(--chart-1)" stroke="var(--surface)" strokeWidth={1} animationDuration={800} />
            <Bar dataKey="independent" stackId="m" fill="var(--chart-2)" stroke="var(--surface)" strokeWidth={1} radius={[4, 4, 0, 0]} animationDuration={800} animationBegin={120} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

/** Running total of learning minutes: the progression curve. */
export function CumulativeArea({ data, height = 'h-52' }: { data: { localDate: string; cumulative: number; total: number }[]; height?: string }) {
  return (
    <div className={`${height} -ml-3`} role="img" aria-label={`Area chart of total learning minutes accumulating over time, reaching ${data[data.length - 1]?.cumulative ?? 0} minutes.`}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="cumFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.4} />
              <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.03} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey="localDate" {...axisProps} tickFormatter={dayTick} interval="preserveStartEnd" minTickGap={14} />
          <YAxis width={36} allowDecimals={false} {...axisProps} />
          <Tooltip
            cursor={{ stroke: 'var(--ink-3)', strokeDasharray: '3 3' }}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <TooltipBox>
                  <div className="text-ink-3">{formatShortDate(payload[0].payload.localDate)}</div>
                  <div>{payload[0].payload.cumulative} min in total</div>
                  <div className="text-ink-3">+{payload[0].payload.total} that day</div>
                </TooltipBox>
              ) : null
            }
          />
          <Area type="stepAfter" dataKey="cumulative" stroke="var(--chart-1)" strokeWidth={2.5} fill="url(#cumFill)" animationDuration={1100} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Two-part donut with the total in the middle and both parts labelled in text. */
export function SplitDonut({ a, b, centerLabel }: { a: { label: string; value: number }; b: { label: string; value: number }; centerLabel: string }) {
  const total = a.value + b.value;
  const data = [
    { name: a.label, value: a.value, fill: 'var(--chart-1)' },
    { name: b.label, value: b.value, fill: 'var(--chart-2)' },
  ];
  const pct = (v: number) => (total ? Math.round((v / total) * 100) : 0);
  return (
    <div className="flex items-center gap-5">
      <div className="relative size-40 shrink-0" role="img" aria-label={`${a.label} ${a.value}, ${b.label} ${b.value}`}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" innerRadius="70%" outerRadius="100%" startAngle={90} endAngle={-270} stroke="var(--surface)" strokeWidth={3} paddingAngle={total && a.value && b.value ? 2 : 0} animationDuration={900}>
              {data.map((d) => (
                <Cell key={d.name} fill={d.fill} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 grid place-items-center text-center pointer-events-none">
          <div>
            <div className="font-serif text-[28px] leading-none tabular-nums">
              <CountUp value={total} />
            </div>
            <div className="text-[11.5px] text-ink-3 mt-1">{centerLabel}</div>
          </div>
        </div>
      </div>
      <ul className="space-y-3 text-[14px] min-w-0">
        {[a, b].map((x, i) => (
          <li key={x.label}>
            <div className="flex items-center gap-2">
              <span className={i === 0 ? 'size-2.5 rounded-full' : 'size-2.5 rounded-[2px]'} style={{ background: i === 0 ? 'var(--chart-1)' : 'var(--chart-2)' }} aria-hidden />
              <span className="text-ink">{x.label}</span>
            </div>
            <div className="text-ink-3 tabular-nums pl-[18px]">
              {x.value} · {pct(x.value)}%
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Before → after intensity for each PAUSE, as slopes. */
export function PauseSlope({ rows, avgBefore, avgAfter }: { rows: { id: string; localDate: string; before: number; after: number }[]; avgBefore: number | null; avgAfter: number | null }) {
  const W = 300;
  const H = 180;
  const pad = { l: 46, r: 46, t: 14, b: 26 };
  const y = (v: number) => pad.t + ((5 - v) / 4) * (H - pad.t - pad.b);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(t);
  }, []);
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-4">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-[340px]" role="img" aria-label={`Intensity before and after ${rows.length} PAUSE sessions. Average ${avgBefore} before, ${avgAfter} after.`}>
        {[1, 2, 3, 4, 5].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--chart-grid)" />
            <text x={pad.l - 12} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--ink-3)">
              {v}
            </text>
          </g>
        ))}
        <text x={pad.l} y={H - 6} textAnchor="middle" fontSize="12" fill="var(--ink-2)">
          Before
        </text>
        <text x={W - pad.r} y={H - 6} textAnchor="middle" fontSize="12" fill="var(--ink-2)">
          After
        </text>
        {rows.map((r, i) => (
          <g key={r.id} style={{ opacity: drawn ? 1 : 0, transition: `opacity .6s ${i * 60}ms` }}>
            <title>{`${formatShortDate(r.localDate)}: ${r.before} → ${r.after}`}</title>
            <line x1={pad.l} x2={W - pad.r} y1={y(r.before)} y2={y(r.after)} stroke="var(--chart-1)" strokeOpacity={0.35} strokeWidth={2} />
            <circle cx={pad.l} cy={y(r.before)} r={4.5} fill="var(--chart-2)" stroke="var(--surface)" strokeWidth={2} />
            <circle cx={W - pad.r} cy={y(r.after)} r={4.5} fill="var(--chart-1)" stroke="var(--surface)" strokeWidth={2} />
          </g>
        ))}
        {avgBefore !== null && avgAfter !== null && (
          <line x1={pad.l} x2={W - pad.r} y1={y(avgBefore)} y2={y(avgAfter)} stroke="var(--ink)" strokeWidth={2.5} strokeDasharray="5 4" style={{ opacity: drawn ? 1 : 0, transition: 'opacity .8s .4s' }} />
        )}
      </svg>
      <div className="text-[14px] text-ink-2 space-y-1">
        <p>
          Average intensity <strong className="font-medium text-ink tabular-nums">{avgBefore}</strong> before →{' '}
          <strong className="font-medium text-ink tabular-nums">{avgAfter}</strong> after.
        </p>
        <p className="text-[12.5px] text-ink-3">Dashed line: the average. Each thin line is one PAUSE.</p>
      </div>
    </div>
  );
}

/** Vertical columns for ordered categories (e.g. recovery times), single hue. */
export function Columns({ items, unit = '' }: { items: { key: string; label: string; count: number }[]; unit?: string }) {
  return (
    <div className="h-52 -ml-3" role="img" aria-label={items.map((i) => `${i.label}: ${i.count}${unit}`).join(', ')}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={items} margin={{ top: 18, right: 12, bottom: 0, left: 0 }} barCategoryGap="28%">
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey="label" {...axisProps} interval={0} tick={{ fill: 'var(--ink-3)', fontSize: 11 }} tickFormatter={(l: string) => l.replace(' minutes', 'm').replace('More than one hour', '>1h').replace('Not recovered yet', 'Not yet').replace('Under 10m', '<10m')} />
          <YAxis width={28} allowDecimals={false} {...axisProps} />
          <Tooltip cursor={{ fill: 'var(--surface-2)', opacity: 0.6 }} content={({ active, payload }) => (active && payload?.length ? <TooltipBox>{`${payload[0].payload.label}: ${payload[0].payload.count}${unit}`}</TooltipBox> : null)} />
          <Bar dataKey="count" fill="var(--chart-1)" radius={[4, 4, 0, 0]} animationDuration={800} label={{ position: 'top', fill: 'var(--ink-2)', fontSize: 11 }} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SeriesLegend({ a, b }: { a: string; b: string }) {
  return (
    <div className="flex gap-4 text-[13px] text-ink-2 mb-2" aria-hidden>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2.5 rounded-full" style={{ background: 'var(--chart-1)' }} /> {a}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2.5 rounded-[2px]" style={{ background: 'var(--chart-2)' }} /> {b}
      </span>
    </div>
  );
}
