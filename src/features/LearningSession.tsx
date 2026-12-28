import { useEffect, useMemo, useState } from 'react';
import { Check, Pause, Play, Plus, Square, Timer } from 'lucide-react';
import { Button, Card, CardTitle, Chips, cn, Field, Input, Scale, Segmented, TextField, toast } from '../components/ui';
import { ACADEMIC_SUBJECTS, INDEPENDENT_SUBJECTS, SESSION_LENGTHS } from '../lib/constants';
import { db, saveRecord, updateProfile } from '../lib/db';
import { emptyLearning } from '../lib/factories';
import { nowTimestamp, toLocalDate } from '../lib/date';
import { readDraft, useProfile, writeDraft } from '../lib/hooks';
import type { LearningSession } from '../lib/types';
import { EnergySlider, StepDots } from './common';

export const ACTIVE_SESSION_KEY = 'learning-active';

type Form = ReturnType<typeof emptyLearning>;
type Stage = 'setup' | 'timer' | 'recall' | 'rate';
interface Active {
  form: Form;
  stage: Stage;
  runningSince: number | null;
  accumulatedMs: number;
}

const fresh = (): Active => ({ form: emptyLearning(), stage: 'setup', runningSince: null, accumulatedMs: 0 });

export function elapsedMs(a: Pick<Active, 'runningSince' | 'accumulatedMs'>, now = Date.now()) {
  return a.accumulatedMs + (a.runningSince ? now - a.runningSince : 0);
}

export const fmt = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

/**
 * One clear action per screen: set up → focus timer → active recall → quick ratings.
 * State lives in a draft so the session survives a refresh or closing the app.
 */
export function LearningSessionFlow({ onDone }: { onDone: () => void }) {
  const [a, setA] = useState<Active>(() => readDraft<Active>(ACTIVE_SESSION_KEY) ?? fresh());
  const [, force] = useState(0);
  const update = (fn: (p: Active) => Active) =>
    setA((prev) => {
      const next = fn(prev);
      writeDraft(ACTIVE_SESSION_KEY, next);
      return next;
    });
  const set = <K extends keyof Form>(k: K, v: Form[K]) => update((p) => ({ ...p, form: { ...p.form, [k]: v } }));

  useEffect(() => {
    if (a.stage !== 'timer' || !a.runningSince) return;
    const id = setInterval(() => force((x) => x + 1), 500);
    return () => clearInterval(id);
  }, [a.stage, a.runningSince]);

  const ms = elapsedMs(a);
  const targetMs = a.form.plannedMinutes * 60000;

  const start = () =>
    update((p) => ({
      ...p,
      stage: 'timer',
      runningSince: Date.now(),
      accumulatedMs: 0,
      form: { ...p.form, localDate: toLocalDate(), startTime: nowTimestamp() },
    }));
  const pause = () => update((p) => ({ ...p, accumulatedMs: elapsedMs(p), runningSince: null }));
  const resume = () => update((p) => ({ ...p, runningSince: Date.now() }));
  const stop = () =>
    update((p) => {
      const total = elapsedMs(p);
      return {
        ...p,
        stage: 'recall',
        accumulatedMs: total,
        runningSince: null,
        form: { ...p.form, endTime: nowTimestamp(), duration: Math.max(1, Math.round(total / 60000)), completed: total >= p.form.plannedMinutes * 60000 * 0.9 },
      };
    });

  const save = async () => {
    await saveRecord(db.learningSessions, a.form);
    writeDraft(ACTIVE_SESSION_KEY, null);
    toast('Learning session saved');
    onDone();
  };
  const discard = () => {
    writeDraft(ACTIVE_SESSION_KEY, null);
    onDone();
  };

  const stages: Stage[] = ['setup', 'timer', 'recall', 'rate'];

  return (
    <Card className="anim-fade-up" data-testid="learning-flow">
      <div className="flex items-center justify-between mb-5">
        <StepDots total={4} current={stages.indexOf(a.stage)} labels={['Set up', 'Focus', 'Recall', 'Reflect']} />
        <button onClick={discard} className="text-[13px] text-ink-3 hover:text-ink underline-offset-2 hover:underline">
          {a.stage === 'setup' ? 'Cancel' : 'Discard session'}
        </button>
      </div>

      {a.stage === 'setup' && <Setup form={a.form} set={set} onStart={start} />}

      {a.stage === 'timer' && (
        <div className="text-center py-4">
          <p className="text-[14px] text-ink-3 mb-1">{a.form.subject || (a.form.category === 'academic' ? 'Academic' : 'Independent')}</p>
          <p className="font-serif text-[22px] mb-6 px-2">{a.form.question || a.form.topic || 'Focus session'}</p>
          <TimerRing progress={Math.min(1, ms / targetMs)} running={!!a.runningSince}>
            <div className="font-serif text-[52px] tabular-nums leading-none" role="timer" aria-live="off" data-testid="timer">
              {fmt(ms)}
            </div>
            <div className="text-[14px] text-ink-3 mt-2">of {a.form.plannedMinutes} min</div>
          </TimerRing>
          <p className="text-[14px] text-ink-2 mt-5 min-h-[22px]" aria-live="polite">
            {ms >= targetMs ? "Time's up. Finish here, or keep going if you're in the flow." : a.runningSince ? '' : 'Paused. Pick up whenever you are ready.'}
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            {a.runningSince ? (
              <Button variant="secondary" size="lg" onClick={pause}>
                <Pause className="size-4" /> Pause
              </Button>
            ) : (
              <Button variant="secondary" size="lg" onClick={resume}>
                <Play className="size-4" /> Resume
              </Button>
            )}
            <Button size="lg" onClick={stop}>
              <Square className="size-4" /> Finish
            </Button>
          </div>
        </div>
      )}

      {a.stage === 'recall' && (
        <div className="space-y-6">
          <div>
            <h3 className="font-serif text-[24px] mb-1">Active recall</h3>
            <p className="text-[14.5px] text-ink-2">Close the source and answer from memory. Partial answers count. Every field is optional.</p>
          </div>
          <TextField multiline label="What are three things I learned?" value={a.form.learningSummary} onChange={(v) => set('learningSummary', v)} placeholder={'1.\n2.\n3.'} rows={4} autoFocus />
          <TextField multiline label="Can I explain it in my own words?" value={a.form.recallExplanation} onChange={(v) => set('recallExplanation', v)} />
          <TextField multiline rows={2} label="What example can I give?" value={a.form.example} onChange={(v) => set('example', v)} />
          <TextField multiline rows={2} label="What question remains unanswered?" value={a.form.unansweredQuestion} onChange={(v) => set('unansweredQuestion', v)} />
          <div className="flex justify-end">
            <Button onClick={() => update((p) => ({ ...p, stage: 'rate' }))}>Continue</Button>
          </div>
        </div>
      )}

      {a.stage === 'rate' && (
        <div className="space-y-6">
          <h3 className="font-serif text-[24px]">How did it feel?</h3>
          <Scale label="Focus" value={a.form.focusRating} onChange={(v) => set('focusRating', v)} low="Scattered" high="Absorbed" />
          <Scale label="Natural interest" value={a.form.naturalInterestRating} onChange={(v) => set('naturalInterestRating', v)} low="Had to push" high="Fascinated" />
          <Scale label="Difficulty" value={a.form.difficultyRating} onChange={(v) => set('difficultyRating', v)} low="Easy" high="Very hard" />
          <Scale label="How well could I explain it from memory?" value={a.form.explainRating} onChange={(v) => set('explainRating', v)} low="Not yet" high="Clearly" />
          <EnergySlider label="Energy now" value={a.form.energyAfter} onChange={(v) => set('energyAfter', v)} />
          <Chips
            label="Did you complete what you planned?"
            options={[
              { value: 'yes', label: 'Yes' },
              { value: 'no', label: 'Not this time' },
            ]}
            value={a.form.completed ? 'yes' : 'no'}
            onChange={(v) => set('completed', v === 'yes')}
          />
          <p className="text-[13.5px] text-ink-3">
            {a.form.duration} min recorded. Shorter sessions are still useful data about what works for you.
          </p>
          <label className="flex items-center gap-3 text-[15px]">
            <input type="checkbox" checked={a.form.markedForRevision} onChange={(e) => set('markedForRevision', e.target.checked)} className="size-5 accent-[var(--sage-strong)]" />
            Mark this for later revision
          </label>
          <div className="flex justify-end">
            <Button onClick={save} size="lg">
              <Check className="size-4" /> Save session
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

function Setup({ form, set, onStart }: { form: Form; set: <K extends keyof Form>(k: K, v: Form[K]) => void; onStart: () => void }) {
  const profile = useProfile();
  const [custom, setCustom] = useState('');
  const [customLen, setCustomLen] = useState(SESSION_LENGTHS.includes(form.plannedMinutes) ? '' : String(form.plannedMinutes));
  const subjects = useMemo(() => {
    const base = form.category === 'academic' ? [...ACADEMIC_SUBJECTS, ...profile.customAcademic] : [...INDEPENDENT_SUBJECTS, ...profile.customIndependent];
    return base.map((s) => ({ value: s, label: s }));
  }, [form.category, profile.customAcademic, profile.customIndependent]);

  const addCustom = async () => {
    const v = custom.trim();
    if (!v) return;
    if (form.category === 'academic') {
      if (!profile.customAcademic.includes(v)) await updateProfile({ customAcademic: [...profile.customAcademic, v] });
    } else if (!profile.customIndependent.includes(v)) await updateProfile({ customIndependent: [...profile.customIndependent, v] });
    set('subject', v);
    setCustom('');
  };

  return (
    <div className="space-y-6">
      <CardTitle kicker="New session">What are you learning?</CardTitle>
      <TextField label="1. What am I learning?" value={form.topic} onChange={(v) => set('topic', v)} placeholder="e.g. Bond pricing and duration" autoFocus />
      <TextField label="2. What question do I want to answer?" optional value={form.question} onChange={(v) => set('question', v)} placeholder="Why do bond prices fall when rates rise?" />
      <Field label="3. Academic or independent?">
        <Segmented
          label="Learning stream"
          value={form.category}
          onChange={(v) => {
            set('category', v);
            set('subject', '');
          }}
          options={[
            { value: 'academic', label: 'Academic' },
            { value: 'independent', label: 'Independent' },
          ]}
        />
      </Field>
      <Chips label="Subject" options={subjects} value={form.subject || null} onChange={(v) => set('subject', v ?? '')} size="sm" />
      <div className="flex gap-2">
        <Input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Add your own subject" aria-label="Custom subject" onKeyDown={(e) => e.key === 'Enter' && addCustom()} />
        <Button variant="secondary" onClick={addCustom} aria-label="Add subject">
          <Plus className="size-4" />
        </Button>
      </div>
      <TextField label="4. What resource am I using?" optional value={form.resource} onChange={(v) => set('resource', v)} placeholder="Lecture notes, a book, a video…" />
      <div className="space-y-2">
        <Chips
          label="5. How much time do I have?"
          options={[...SESSION_LENGTHS.map((n) => ({ value: String(n), label: `${n} min` })), { value: 'custom', label: 'Custom' }]}
          value={SESSION_LENGTHS.includes(form.plannedMinutes) && !customLen ? String(form.plannedMinutes) : 'custom'}
          onChange={(v) => {
            if (v === 'custom' || v === null) setCustomLen(customLen || String(form.plannedMinutes));
            else {
              setCustomLen('');
              set('plannedMinutes', Number(v));
            }
          }}
        />
        {customLen !== '' && (
          <div className="flex items-center gap-2">
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={240}
              value={customLen}
              aria-label="Custom minutes"
              className="w-28"
              onChange={(e) => {
                setCustomLen(e.target.value);
                const n = Number(e.target.value);
                if (n >= 1 && n <= 240) set('plannedMinutes', Math.round(n));
              }}
            />
            <span className="text-ink-2">minutes</span>
          </div>
        )}
      </div>
      <EnergySlider label="Energy before starting" optional value={form.energyBefore} onChange={(v) => set('energyBefore', v)} />
      <Button size="lg" className="w-full" onClick={onStart} data-testid="start-timer">
        <Timer className="size-5" /> Start {form.plannedMinutes}-minute session
      </Button>
    </div>
  );
}

export function TimerRing({ progress, running, children }: { progress: number; running: boolean; children: React.ReactNode }) {
  const r = 108;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative mx-auto size-64 grid place-items-center">
      <svg viewBox="0 0 240 240" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="120" cy="120" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="8" />
        <circle
          cx="120"
          cy="120"
          r={r}
          fill="none"
          stroke="var(--sage)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - progress)}
          className={cn('transition-[stroke-dashoffset] duration-500', !running && 'opacity-60')}
        />
      </svg>
      <div className="relative text-center">{children}</div>
    </div>
  );
}

export type { LearningSession };
