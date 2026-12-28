/**
 * Small, dependency-free UI primitives (shadcn-style API, hand-rolled to keep
 * the bundle lean and offline-friendly).
 */
import { forwardRef, useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { createPortal } from 'react-dom';

export const cn = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(' ');

// ───────────────────────────── Button ─────────────────────────────

type Variant = 'primary' | 'secondary' | 'ghost' | 'quiet' | 'danger';
export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }>(
  function Button({ variant = 'primary', size = 'md', className, type = 'button', ...rest }, ref) {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center gap-2 rounded-full font-medium transition-[background,color,transform,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] active:duration-100 disabled:opacity-50 disabled:pointer-events-none select-none',
          size === 'sm' && 'h-9 px-3.5 text-sm',
          size === 'md' && 'h-11 px-5 text-[15px]',
          size === 'lg' && 'h-13 px-6 text-base',
          variant === 'primary' && 'bg-sage-strong text-white shadow-[0_6px_16px_-6px_rgb(23_84_47/0.55)] hover:bg-sage hover:-translate-y-px hover:shadow-[0_10px_22px_-8px_rgb(23_84_47/0.6)] dark:text-forest',
          variant === 'secondary' && 'bg-surface text-ink border border-line hover:bg-surface-2',
          variant === 'ghost' && 'text-ink-2 hover:bg-surface-2 hover:text-ink',
          variant === 'quiet' && 'bg-sage-soft text-sage-strong hover:brightness-[0.97]',
          variant === 'danger' && 'bg-surface text-[#8a4b3c] border border-[#e6cfc8] hover:bg-[#f7ece8] dark:text-[#e7a896] dark:border-[#5a3b33] dark:hover:bg-[#2f2320]',
          className,
        )}
        {...rest}
      />
    );
  },
);

// ───────────────────────────── Card ─────────────────────────────

export function Card({ className, children, as: As = 'section', interactive, ...rest }: { className?: string; children: ReactNode; as?: 'section' | 'div' | 'article'; interactive?: boolean } & Record<string, unknown>) {
  return (
    <As className={cn('rounded-[26px] bg-surface shadow-soft border border-line/60 p-5 sm:p-6', interactive && 'lift', className)} {...rest}>
      {children}
    </As>
  );
}

export function CardTitle({ children, kicker, className, id }: { children: ReactNode; kicker?: ReactNode; className?: string; id?: string }) {
  return (
    <div className={cn('mb-4', className)}>
      {kicker && <div className="text-[12px] font-medium uppercase tracking-[0.08em] text-ink-3 mb-1">{kicker}</div>}
      <h2 id={id} className="font-serif text-[22px] leading-snug text-ink">
        {children}
      </h2>
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-6 flex items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-serif text-[34px] sm:text-[40px] leading-[1.1] tracking-[-0.01em]">{title}</h1>
        {subtitle && <p className="mt-1.5 text-ink-2 text-[15px]">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}

// ───────────────────────────── Form fields ─────────────────────────────

export function Field({ label, hint, children, htmlFor, optional }: { label: ReactNode; hint?: ReactNode; children: ReactNode; htmlFor?: string; optional?: boolean }) {
  return (
    <div className="space-y-2">
      <label htmlFor={htmlFor} className="block text-[15px] font-medium text-ink">
        {label}
        {optional && <span className="ml-1.5 text-[13px] font-normal text-ink-3">optional</span>}
      </label>
      {hint && <p className="text-[13px] text-ink-3 -mt-1">{hint}</p>}
      {children}
    </div>
  );
}

const inputCls =
  'w-full rounded-2xl bg-surface-2/70 border border-transparent px-4 py-3 text-ink placeholder:text-ink-3/80 focus:bg-surface focus:border-line focus:outline-none focus-visible:outline-2 focus-visible:outline-[var(--focus)] transition-colors';

export const TextArea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function TextArea({ className, rows = 3, ...rest }, ref) {
  return <textarea ref={ref} rows={rows} className={cn(inputCls, 'resize-y min-h-[52px] leading-relaxed', className)} {...rest} />;
});

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cn(inputCls, 'h-12', className)} {...rest} />;
});

export function TextField({ label, value, onChange, placeholder, multiline, optional, rows, hint, autoFocus }: {
  label: ReactNode;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  optional?: boolean;
  rows?: number;
  hint?: ReactNode;
  autoFocus?: boolean;
}) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id} optional={optional} hint={hint}>
      {multiline ? (
        <TextArea id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} rows={rows} autoFocus={autoFocus} />
      ) : (
        <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoFocus={autoFocus} />
      )}
    </Field>
  );
}

// ───────────────────────────── Choice chips ─────────────────────────────

interface ChipOption {
  value: string;
  label: string;
}

export function Chips({ options, value, onChange, label, multiple, optional, hint, size = 'md', columns }: {
  options: ChipOption[];
  value: string | string[] | null;
  onChange: (v: any) => void; // eslint-disable-line @typescript-eslint/no-explicit-any
  label?: ReactNode;
  multiple?: boolean;
  optional?: boolean;
  hint?: ReactNode;
  size?: 'sm' | 'md';
  columns?: boolean;
}) {
  const id = useId();
  const selected = (v: string) => (Array.isArray(value) ? value.includes(v) : value === v);
  const toggle = (v: string) => {
    if (multiple) {
      const arr = Array.isArray(value) ? value : [];
      onChange(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
    } else onChange(value === v ? null : v);
  };
  return (
    <div role="group" aria-labelledby={label ? id : undefined} className="space-y-2">
      {label && (
        <div id={id} className="text-[15px] font-medium text-ink">
          {label}
          {optional && <span className="ml-1.5 text-[13px] font-normal text-ink-3">optional</span>}
          {multiple && <span className="ml-1.5 text-[13px] font-normal text-ink-3">choose any</span>}
        </div>
      )}
      {hint && <p className="text-[13px] text-ink-3">{hint}</p>}
      <div className={cn(columns ? 'grid grid-cols-1 sm:grid-cols-2 gap-2' : 'flex flex-wrap gap-2')}>
        {options.map((o) => {
          const on = selected(o.value);
          return (
            <button
              key={o.value}
              type="button"
              role={multiple ? 'checkbox' : 'radio'}
              aria-checked={on}
              onClick={() => toggle(o.value)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border text-left transition-[background,border-color,color,transform] duration-200 active:scale-[0.96]',
                size === 'md' ? 'min-h-11 px-4 py-2 text-[15px]' : 'min-h-9 px-3 py-1.5 text-sm',
                columns && 'rounded-2xl justify-start',
                on ? 'bg-sage-soft border-sage text-ink font-medium' : 'bg-surface border-line text-ink-2 hover:border-ink-3/40 hover:text-ink',
              )}
            >
              {on && <Check aria-hidden className="size-4 text-sage-strong shrink-0 anim-pop" strokeWidth={2.5} />}
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ───────────────────────────── Rating scale 1–5 ─────────────────────────────

export function Scale({ label, value, onChange, low = 'Low', high = 'High', optional, hint }: {
  label: ReactNode;
  value: number | null;
  onChange: (v: number | null) => void;
  low?: string;
  high?: string;
  optional?: boolean;
  hint?: ReactNode;
}) {
  const id = useId();
  return (
    <div role="radiogroup" aria-labelledby={id} className="space-y-2">
      <div id={id} className="text-[15px] font-medium text-ink">
        {label}
        {optional && <span className="ml-1.5 text-[13px] font-normal text-ink-3">optional</span>}
      </div>
      {hint && <p className="text-[13px] text-ink-3">{hint}</p>}
      <div className="flex gap-2">
        {[1, 2, 3, 4, 5].map((n) => {
          const on = value === n;
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={`${n} of 5${n === 1 ? ` (${low})` : n === 5 ? ` (${high})` : ''}`}
              onClick={() => onChange(on ? null : n)}
              className={cn(
                'h-12 flex-1 rounded-2xl border text-[16px] font-medium transition-[background,border-color,color,transform] duration-200 active:scale-[0.95] tabular-nums',
                on ? 'bg-sage-strong border-sage-strong text-white dark:text-forest scale-[1.03]' : 'bg-surface border-line text-ink-2 hover:border-ink-3/40',
              )}
            >
              {n}
            </button>
          );
        })}
      </div>
      <div className="flex justify-between text-[12px] text-ink-3 px-1">
        <span>{low}</span>
        <span>{high}</span>
      </div>
    </div>
  );
}

// ───────────────────────────── Sheet (bottom sheet on mobile, dialog on desktop) ─────────────────────────────

/** Makes the app behind a modal unreachable to keyboard and screen readers while it is open. */
let inertCount = 0;
export function useInertShell(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const el = document.getElementById('app-shell');
    inertCount++;
    el?.setAttribute('inert', '');
    el?.setAttribute('aria-hidden', 'true');
    return () => {
      inertCount = Math.max(0, inertCount - 1);
      if (inertCount === 0) {
        el?.removeAttribute('inert');
        el?.removeAttribute('aria-hidden');
      }
    };
  }, [active]);
}

export function Sheet({ open, onClose, title, children, wide, footer, labelledBy }: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  wide?: boolean;
  footer?: ReactNode;
  labelledBy?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [render, setRender] = useState(open);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (open) {
      setRender(true);
      setLeaving(false);
      return;
    }
    if (!render) return;
    setLeaving(true);
    const t = setTimeout(() => {
      setRender(false);
      setLeaving(false);
    }, 240);
    return () => clearTimeout(t);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const active = render && !leaving;
  useInertShell(active);
  useEffect(() => {
    if (!active) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && ref.current) {
        const f = ref.current.querySelectorAll<HTMLElement>('button, [href], input, textarea, select, [tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    setTimeout(() => ref.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus() ?? ref.current?.focus(), 30);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      prev?.focus?.();
    };
  }, [active, onClose]);
  if (!render) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className={cn('absolute inset-0 bg-forest/40 backdrop-blur-[3px]', leaving ? 'anim-fade-out' : 'anim-fade')} onClick={onClose} aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy ?? (title ? titleId : undefined)}
        tabIndex={-1}
        className={cn(
          'relative w-full bg-bg sm:rounded-[28px] rounded-t-[28px] shadow-2xl flex flex-col max-h-[92dvh] focus:outline-none',
          leaving ? 'sheet-out pointer-events-none' : 'sheet-in',
          wide ? 'sm:max-w-2xl' : 'sm:max-w-lg',
        )}
      >
        <div className="sm:hidden mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-line" aria-hidden />
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 pt-4 sm:pt-6 pb-2">
          {title ? (
            <h2 id={titleId} className="font-serif text-[24px] leading-tight">
              {title}
            </h2>
          ) : (
            <span />
          )}
          <button onClick={onClose} className="shrink-0 -mr-1 size-10 grid place-items-center rounded-full text-ink-2 hover:bg-surface-2 transition-colors" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 sm:px-6 pb-5 flex-1">{children}</div>
        {footer && <div className="border-t border-line/70 px-5 sm:px-6 py-3.5 safe-bottom bg-bg sm:rounded-b-[28px]">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

// ───────────────────────────── Collapsible ─────────────────────────────

export function Collapsible({ title, children, defaultOpen = false, subtitle }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean; subtitle?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div className="rounded-2xl border border-line bg-surface">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left">
        <span>
          <span className="block text-[15px] font-medium">{title}</span>
          {subtitle && <span className="block text-[13px] text-ink-3">{subtitle}</span>}
        </span>
        <ChevronDown className={cn('size-5 text-ink-3 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <div id={id} className="px-4 pb-4 space-y-5">
          {children}
        </div>
      )}
    </div>
  );
}

// ───────────────────────────── Misc ─────────────────────────────

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = wrap.current?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (el) setPill({ left: el.offsetLeft, width: el.offsetWidth });
    };
    measure();
    window.addEventListener('resize', measure);
    document.fonts?.ready.then(measure);
    return () => window.removeEventListener('resize', measure);
  }, [value, options.map((o) => o.label).join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={wrap} role="tablist" aria-label={label} className="relative inline-flex max-w-full overflow-x-auto rounded-full bg-surface-2 p-1">
      {pill && (
        <span
          aria-hidden
          className="absolute top-1 bottom-1 rounded-full bg-surface shadow-soft transition-[transform,width] duration-400 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{ transform: `translateX(${pill.left - 4}px)`, width: pill.width, left: 4 }}
        />
      )}
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          type="button"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn('relative z-[1] whitespace-nowrap rounded-full px-4 h-9 text-[14px] font-medium transition-colors duration-300', value === o.value ? 'text-ink' : 'text-ink-2 hover:text-ink')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="text-center py-10 px-4">
      {icon && <div className="mx-auto mb-3 size-12 rounded-full bg-sage-softer grid place-items-center text-sage">{icon}</div>}
      <p className="font-serif text-[20px]">{title}</p>
      {children && <div className="mt-1.5 text-ink-2 text-[15px] max-w-sm mx-auto">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Pill({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'sage' | 'clay' }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12.5px] font-medium',
        tone === 'neutral' && 'bg-surface-2 text-ink-2',
        tone === 'sage' && 'bg-sage-soft text-sage-strong',
        tone === 'clay' && 'bg-clay-soft text-[#7c5a3a] dark:text-clay',
      )}
    >
      {children}
    </span>
  );
}

/** Polite live-region toast. */
let toastFn: ((m: string) => void) | null = null;
export function toast(message: string) {
  toastFn?.(message);
}
export function Toaster() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let t: number;
    toastFn = (m) => {
      setMsg(m);
      window.clearTimeout(t);
      t = window.setTimeout(() => setMsg(null), 2600);
    };
    return () => {
      toastFn = null;
    };
  }, []);
  return (
    <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-24 lg:bottom-8 z-[60] flex justify-center px-4">
      {msg && <div key={msg + Date.now()} className="anim-fade-up rounded-full bg-forest text-[#e9f2dc] px-5 py-2.5 text-[14px] shadow-lg flex items-center gap-2"><span className="size-1.5 rounded-full bg-clay" aria-hidden />{msg}</div>}
    </div>
  );
}

export function DateField({ value, onChange, max, label = 'Date' }: { value: string; onChange: (v: string) => void; max?: string; label?: string }) {
  const id = useId();
  return (
    <div className="flex items-center gap-3">
      <label htmlFor={id} className="text-[14px] text-ink-2">
        {label}
      </label>
      <input
        id={id}
        type="date"
        value={value}
        max={max}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        className="h-10 rounded-xl bg-surface-2/70 px-3 text-[15px] text-ink border border-transparent focus:border-line"
      />
    </div>
  );
}

export function ConfirmButton({ onConfirm, children, confirmText = 'Tap again to confirm', variant = 'danger', size = 'sm' }: { onConfirm: () => void; children: ReactNode; confirmText?: string; variant?: Variant; size?: 'sm' | 'md' }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3500);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <Button variant={variant} size={size} onClick={() => (armed ? (setArmed(false), onConfirm()) : setArmed(true))}>
      {armed ? confirmText : children}
    </Button>
  );
}
