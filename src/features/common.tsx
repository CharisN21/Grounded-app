import { useId, type ReactNode } from 'react';
import { Phone, ShieldAlert } from 'lucide-react';
import { cn } from '../components/ui';
import { useProfile } from '../lib/hooks';

const ENERGY_WORDS = ['', 'Very low', 'Low', 'Steady', 'Good', 'High'];

export function EnergySlider({ value, onChange, label = 'Energy', optional }: { value: number | null; onChange: (v: number) => void; label?: string; optional?: boolean }) {
  const id = useId();
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-[15px] font-medium">
          {label}
          {optional && <span className="ml-1.5 text-[13px] font-normal text-ink-3">optional</span>}
        </label>
        <span className="text-[14px] text-ink-2 tabular-nums" aria-hidden>
          {value ? `${value}/5 · ${ENERGY_WORDS[value]}` : 'Not set'}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={1}
        max={5}
        step={1}
        value={value ?? 3}
        onChange={(e) => onChange(Number(e.target.value))}
        onClick={(e) => onChange(Number((e.target as HTMLInputElement).value))}
        aria-valuetext={value ? `${value} of 5, ${ENERGY_WORDS[value]}` : 'Not set'}
        className={cn('g-range', !value && 'opacity-60')}
      />
      <div className="flex justify-between text-[12px] text-ink-3 px-0.5" aria-hidden>
        <span>1</span>
        <span>2</span>
        <span>3</span>
        <span>4</span>
        <span>5</span>
      </div>
    </div>
  );
}

export function SafetyNotice({ compact }: { compact?: boolean }) {
  const profile = useProfile();
  const s = profile.support;
  return (
    <aside aria-label="Safety and support" className={cn('rounded-2xl bg-surface-2/70 text-ink-2 leading-relaxed', compact ? 'p-3.5 text-[13px]' : 'p-4 text-[14px]')}>
      <div className="flex gap-2.5">
        <ShieldAlert className="size-[18px] shrink-0 mt-0.5 text-ink-3" aria-hidden />
        <div className="space-y-1.5">
          <p>
            Grounded is a self-reflection tool. It is not therapy, diagnosis or emergency support.
            {!compact && ' If you are in danger, may have overdosed, or feel unable to keep yourself or someone else safe, get immediate help from a person: call 999 or 112 in Kenya, go to the nearest hospital, or contact someone nearby.'}
          </p>
          {compact && <p>If you are in danger or feel unable to stay safe, call 999 or 112, or go to the nearest hospital now.</p>}
          {(s.trustedContact || s.professionalContact) && (
            <div className="flex flex-wrap gap-2 pt-1">
              {s.trustedContact && <ContactLink name={s.trustedName || 'Trusted person'} contact={s.trustedContact} />}
              {s.professionalContact && <ContactLink name={s.professionalName || 'Professional support'} contact={s.professionalContact} />}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

function ContactLink({ name, contact }: { name: string; contact: string }) {
  const isPhone = /^[+\d][\d\s()-]{5,}$/.test(contact.trim());
  const content = (
    <>
      <Phone className="size-3.5" aria-hidden /> {name}
      <span className="text-ink-3">· {contact}</span>
    </>
  );
  return isPhone ? (
    <a href={`tel:${contact.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-1.5 rounded-full bg-surface border border-line px-3 py-1.5 text-ink">
      {content}
    </a>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-surface border border-line px-3 py-1.5 text-ink">{content}</span>
  );
}

export function StepDots({ total, current, labels }: { total: number; current: number; labels?: string[] }) {
  return (
    <div className="flex items-center gap-1.5" aria-label={`Step ${current + 1} of ${total}${labels ? `: ${labels[current]}` : ''}`} role="img">
      {Array.from({ length: total }).map((_, i) => (
        <span key={i} className={cn('h-1.5 rounded-full transition-all', i === current ? 'w-6 bg-sage-strong' : i < current ? 'w-1.5 bg-sage' : 'w-1.5 bg-line')} />
      ))}
    </div>
  );
}

export function Prose({ children }: { children: ReactNode }) {
  return <div className="text-[16px] leading-relaxed text-ink-2 space-y-3">{children}</div>;
}
