import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { usePrefersReducedMotion } from '../lib/hooks';
import { cn } from './ui';
import { formatShortDate, toLocalDate } from '../lib/date';
import type { JourneyCell } from '../lib/insights';

/** Animated number that counts up to its value once it appears. */
export function CountUp({ value, decimals = 0, duration = 900 }: { value: number; decimals?: number; duration?: number }) {
  const reduced = usePrefersReducedMotion();
  const [shown, setShown] = useState(reduced ? value : 0);
  const from = useRef(0);
  useEffect(() => {
    if (reduced) {
      setShown(value);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(a + (value - a) * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced, duration]);
  return <>{shown.toFixed(decimals)}</>;
}

/** Ring that fills to value/max on mount. Label always shown as text. */
export function ProgressRing({ value, max, size = 120, stroke = 10, children, label, tone = 'green' }: {
  value: number;
  max: number;
  size?: number;
  stroke?: number;
  children?: ReactNode;
  label: string;
  tone?: 'green' | 'rose';
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(t);
  }, []);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = max > 0 ? Math.min(1, value / max) : 0;
  const gid = useId();
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            {tone === 'green' ? (
              <>
                <stop offset="0%" stopColor="var(--seq-3)" />
                <stop offset="100%" stopColor="var(--sage-strong)" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="var(--clay)" />
                <stop offset="100%" stopColor="var(--clay-strong)" />
              </>
            )}
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${gid})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={mounted ? c * (1 - p) : c}
          style={{ transition: 'stroke-dashoffset 1.1s cubic-bezier(0.22,1,0.36,1)' }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

/** Thin horizontal progress bar that grows on mount. */
export function GrowBar({ pct, color = 'var(--chart-1)', className, height = 8 }: { pct: number; color?: string; className?: string; height?: number }) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const t = requestAnimationFrame(() => setW(Math.max(0, Math.min(100, pct))));
    return () => cancelAnimationFrame(t);
  }, [pct]);
  return (
    <div className={cn('rounded-full bg-surface-2 overflow-hidden', className)} style={{ height }} aria-hidden>
      <div className="h-full rounded-full" style={{ width: `${w}%`, background: color, transition: 'width 0.9s cubic-bezier(0.22,1,0.36,1)' }} />
    </div>
  );
}

const SEQ = ['', 'var(--seq-1)', 'var(--seq-2)', 'var(--seq-3)', 'var(--seq-4)', 'var(--seq-5)'];

/**
 * The 14-day journey: one tile per day, shaded by that day's average energy
 * (single-hue ramp). Days without entries show as a dotted outline, never as failure.
 * Small marks show learning minutes; the number is the day of the month.
 */
export function JourneyHeatmap({ cells, onSelect, compact }: { cells: JourneyCell[]; onSelect?: (d: string) => void; compact?: boolean }) {
  const today = toLocalDate();
  const maxMin = Math.max(10, ...cells.map((c) => c.minutes));
  const cols = cells.length <= 14 ? 7 : 7;
  return (
    <div className="max-w-[560px]">
      <ol className="grid gap-1.5 sm:gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }} aria-label="Daily journey">
        {cells.map((c, i) => {
          const future = c.localDate > today;
          const e = c.energy ? Math.round(c.energy) : 0;
          const dark = e >= 4;
          const label = `${formatShortDate(c.localDate)}: ${
            future ? 'upcoming' : !c.logged ? 'not logged' : `${c.energy ? `energy ${c.energy} of 5, ` : ''}${c.minutes} learning minutes, ${c.emotional} emotional log${c.emotional === 1 ? '' : 's'}`
          }`;
          const Tag = onSelect && c.logged ? 'button' : 'div';
          return (
            <li key={c.localDate} className="anim-fade-up" style={{ animationDelay: `${i * 25}ms` }}>
              <Tag
                {...(Tag === 'button' ? { type: 'button', onClick: () => onSelect?.(c.localDate) } : {})}
                aria-label={label}
                title={label}
                className={cn(
                  'relative w-full rounded-xl sm:rounded-2xl flex flex-col justify-between text-left transition-transform duration-300',
                  compact ? 'aspect-square p-1.5' : 'aspect-[1/1.05] p-2',
                  Tag === 'button' && 'hover:scale-[1.06] active:scale-[0.97] cursor-pointer',
                  c.localDate === today && 'ring-2 ring-clay ring-offset-2 ring-offset-[var(--surface)]',
                  !c.logged && !future && 'border-[1.5px] border-dashed border-line',
                  future && 'bg-surface-2/50',
                )}
                style={c.logged ? { background: e ? SEQ[e] : 'var(--sage-softer)' } : undefined}
              >
                <span className={cn('text-[11px] sm:text-[12px] font-medium tabular-nums leading-none', dark ? 'text-white dark:text-forest' : 'text-ink-2')}>{Number(c.localDate.slice(8))}</span>
                {c.minutes > 0 && (
                  <span className="block h-[3px] rounded-full" style={{ width: `${Math.max(18, (c.minutes / maxMin) * 100)}%`, background: dark ? 'rgba(255,255,255,.85)' : 'var(--clay)' }} aria-hidden />
                )}
              </Tag>
            </li>
          );
        })}
      </ol>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-ink-3">
        <span className="inline-flex items-center gap-1.5">
          Energy
          <span className="inline-flex" aria-hidden>
            {[1, 2, 3, 4, 5].map((n) => (
              <span key={n} className="size-3 first:rounded-l last:rounded-r" style={{ background: SEQ[n] }} />
            ))}
          </span>
          low → high
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-[3px] w-4 rounded-full bg-clay" aria-hidden /> learning
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded border border-dashed border-ink-3/50" aria-hidden /> not logged
        </span>
      </div>
    </div>
  );
}
