import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Pause as PauseIcon, Play, X } from 'lucide-react';
import { useInertShell, Button, Chips, cn, Scale, TextField, toast } from '../components/ui';
import { ALTERNATIVES, GROUNDING, MOODS, RECOVERY_RESULTS, RECOVERY_TIMES, TRIGGERS, URGES } from '../lib/constants';
import { db, saveRecord } from '../lib/db';
import { emptyPause } from '../lib/factories';
import { usePrefersReducedMotion } from '../lib/hooks';
import { SafetyNotice, StepDots } from './common';

const STAGES = [
  { letter: 'P', name: 'Pause' },
  { letter: 'A', name: 'Acknowledge' },
  { letter: 'U', name: 'Understand your body' },
  { letter: 'S', name: 'Substitute the response' },
  { letter: 'E', name: 'Engage again' },
  { letter: '', name: 'How are you now?' },
];

type Form = ReturnType<typeof emptyPause>;

export function PauseFlow({ onClose }: { onClose: () => void }) {
  const [stage, setStage] = useState(0);
  const [form, setForm] = useState<Form>(() => emptyPause());
  const [confirmClose, setConfirmClose] = useState(false);
  const startedAt = useRef(Date.now());
  const headingRef = useRef<HTMLHeadingElement>(null);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  useInertShell(true);

  useEffect(() => {
    headingRef.current?.focus();
  }, [stage]);

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && requestClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', onKey);
    };
  });

  const touched =
    !!(form.emotion || form.trigger || form.intensityBefore || form.whatHappened || form.escaping || form.need || form.feelingNote || form.selectedAlternativeAction.length || form.followUpAction);

  const save = async (completed: boolean) => {
    // If the user didn't choose a recovery time, use the elapsed time as a gentle default only when they finished.
    let recoveryDuration = form.recoveryDuration;
    if (!recoveryDuration && completed && form.recoveryStatus && form.recoveryStatus !== 'not_yet') {
      const mins = (Date.now() - startedAt.current) / 60000;
      recoveryDuration = mins < 10 ? 'lt10' : mins < 30 ? '10_30' : mins < 60 ? '30_60' : 'gt60';
    }
    await saveRecord(db.pauseSessions, { ...form, recoveryDuration, completedStage: completed ? 5 : stage });
    toast(completed ? 'PAUSE saved. Well done for stopping.' : 'Saved what you had.');
    onClose();
  };

  function requestClose() {
    if (touched) setConfirmClose(true);
    else onClose();
  }

  const s = STAGES[stage];

  return (
    <div className="fixed inset-0 z-50 bg-gradient-to-b from-sky/60 via-bg to-bg flex flex-col sheet-in" role="dialog" aria-modal="true" aria-labelledby="pause-heading">
      <div className="flex items-center justify-between px-4 sm:px-8 pt-4 safe-top">
        <StepDots total={STAGES.length} current={stage} labels={STAGES.map((x) => x.name)} />
        <button onClick={requestClose} className="size-11 grid place-items-center rounded-full text-ink-2 hover:bg-surface-2" aria-label="Close PAUSE">
          <X className="size-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-xl px-5 sm:px-8 py-6">
          {stage === 0 && <p className="text-[13px] uppercase tracking-[0.1em] text-ink-3 mb-2">Let's pause for a moment.</p>}
          <div className="flex items-baseline gap-3 mb-6">
            {s.letter && (
              <span className="font-serif text-[56px] leading-none text-clay anim-pop" key={s.letter} aria-hidden>
                {s.letter}
              </span>
            )}
            <h2 id="pause-heading" ref={headingRef} tabIndex={-1} className="font-serif text-[30px] leading-tight focus:outline-none">
              {s.name}
            </h2>
          </div>

          {stage === 0 && (
            <div className="space-y-4 text-[17px] leading-relaxed text-ink-2">
              <p>Stop what you're doing for a moment. You don't have to act on anything right now.</p>
              <p>If you can, step away from whatever set this off: put the phone face down, leave the room, or stand up.</p>
              <p>The feeling is real, and it will change. Nothing needs to be decided in the next few minutes.</p>
            </div>
          )}

          {stage === 1 && (
            <div className="space-y-6">
              <Chips label="What am I feeling?" options={MOODS} value={form.emotion} onChange={(v) => set('emotion', v)} size="sm" />
              <Scale label="How strong is it?" value={form.intensityBefore} onChange={(v) => set('intensityBefore', v)} low="Mild" high="Very strong" />
              <Chips label="What happened?" optional options={TRIGGERS} value={form.trigger} onChange={(v) => set('trigger', v)} size="sm" />
              <TextField label="In a few words" optional value={form.whatHappened} onChange={(v) => set('whatHappened', v)} />
              <TextField label="What am I trying to escape?" optional value={form.escaping} onChange={(v) => set('escaping', v)} />
              <Chips label="What do I feel pulled towards?" optional options={URGES} value={form.urge} onChange={(v) => set('urge', v)} size="sm" hint="Private, and no details needed." />
              <TextField label="What do I need?" optional value={form.need} onChange={(v) => set('need', v)} placeholder="Rest, company, reassurance, food, quiet…" />
            </div>
          )}

          {stage === 2 && (
            <div className="space-y-6">
              <Chips
                label="Choose what feels right"
                options={GROUNDING.filter((g) => g.value !== 'both')}
                value={form.selectedGroundingExercise === 'both' ? 'breathing' : form.selectedGroundingExercise}
                onChange={(v) => set('selectedGroundingExercise', v)}
              />
              {(form.selectedGroundingExercise === 'breathing' || !form.selectedGroundingExercise) && <BreathingGuide />}
              {form.selectedGroundingExercise === 'five_senses' && <FiveThings />}
              {form.selectedGroundingExercise === 'skipped' && <p className="text-ink-2">That's okay. Move on whenever you're ready.</p>}
            </div>
          )}

          {stage === 3 && (
            <div className="space-y-6">
              <p className="text-[16px] text-ink-2">Instead of the urge, what could you do for the next few minutes?</p>
              <Chips multiple columns options={ALTERNATIVES} value={form.selectedAlternativeAction} onChange={(v) => set('selectedAlternativeAction', v)} />
              {form.selectedAlternativeAction.includes('other') && <TextField label="Other" value={form.alternativeNote} onChange={(v) => set('alternativeNote', v)} />}
            </div>
          )}

          {stage === 4 && (
            <div className="space-y-6">
              <TextField multiline label="What is one small thing you can return to now?" value={form.followUpAction} onChange={(v) => set('followUpAction', v)} placeholder="Make tea. Open the notes. Text a friend back." autoFocus />
              <p className="text-[14px] text-ink-3">Small is good. You can come back to bigger things later.</p>
            </div>
          )}

          {stage === 5 && (
            <div className="space-y-6">
              <Scale label="How strong is the feeling now?" value={form.intensityAfter} onChange={(v) => set('intensityAfter', v)} low="Mild" high="Very strong" optional />
              <Chips label="Did this help?" options={RECOVERY_RESULTS} value={form.recoveryStatus} onChange={(v) => set('recoveryStatus', v)} />
              <Chips label="Roughly how long did it take?" optional options={RECOVERY_TIMES} value={form.recoveryDuration} onChange={(v) => set('recoveryDuration', v)} size="sm" />
              <TextField multiline label="Notes" optional value={form.notes} onChange={(v) => set('notes', v)} />
              {form.recoveryStatus === 'not_yet' && (
                <p className="rounded-2xl bg-sage-softer p-4 text-[15px] text-ink-2">
                  That's okay. Some moments take longer. You could try another option from the list, reach out to someone, or simply rest. You can run PAUSE again any time.
                </p>
              )}
              <SafetyNotice compact />
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-line/70 px-4 sm:px-8 py-3.5 safe-bottom">
        <div className="mx-auto max-w-xl flex items-center gap-3">
          {stage > 0 && (
            <Button variant="ghost" onClick={() => setStage(stage - 1)}>
              <ArrowLeft className="size-4" /> Back
            </Button>
          )}
          <div className="flex-1" />
          {stage < 5 ? (
            <Button onClick={() => setStage(stage + 1)} size="lg">
              {stage === 0 ? "I've paused" : 'Continue'} <ArrowRight className="size-4" />
            </Button>
          ) : (
            <Button onClick={() => save(true)} size="lg">
              Save & finish
            </Button>
          )}
        </div>
      </div>

      {confirmClose && (
        <div className="fixed inset-0 z-[55] grid place-items-center bg-[#1c1e1b]/35 p-4" role="alertdialog" aria-modal="true" aria-labelledby="pause-close-title">
          <div className="w-full max-w-sm rounded-3xl bg-bg p-6 shadow-2xl anim-fade-up">
            <h3 id="pause-close-title" className="font-serif text-[22px] mb-2">
              Keep what you've noted?
            </h3>
            <p className="text-ink-2 text-[15px] mb-5">Even a partial PAUSE is useful for spotting patterns later.</p>
            <div className="flex flex-col gap-2">
              <Button onClick={() => save(false)}>Save and close</Button>
              <Button variant="secondary" onClick={onClose}>
                Close without saving
              </Button>
              <Button variant="ghost" onClick={() => setConfirmClose(false)}>
                Keep going
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Comfortable inhale (4s) and a slightly longer exhale (6s). No breath-holding. */
export function BreathingGuide() {
  const reduced = usePrefersReducedMotion();
  const [running, setRunning] = useState(true);
  const [phase, setPhase] = useState<'in' | 'out'>('in');
  const [count, setCount] = useState(4);
  const [cycles, setCycles] = useState(0);

  useEffect(() => {
    if (!running) return;
    const t = setTimeout(() => {
      if (count > 1) setCount(count - 1);
      else if (phase === 'in') {
        setPhase('out');
        setCount(6);
      } else {
        setPhase('in');
        setCount(4);
        setCycles((c) => c + 1);
      }
    }, 1000);
    return () => clearTimeout(t);
  }, [running, count, phase]);

  const scale = phase === 'in' ? 1 : 0.62;
  return (
    <div className="rounded-3xl bg-surface border border-line/60 p-6 flex flex-col items-center">
      <div className="relative size-56 grid place-items-center" aria-hidden>
        <div className="absolute inset-0 rounded-full bg-sky/50" />
        <div
          className="absolute inset-4 rounded-full bg-gradient-to-br from-sage-soft to-[color-mix(in_oklab,var(--sage)_35%,var(--sage-soft))] border border-sage/30 shadow-[0_0_60px_-10px_var(--sage)]"
          style={{
            transform: reduced ? 'none' : `scale(${running ? scale : 0.8})`,
            transition: reduced ? 'none' : `transform ${phase === 'in' ? 4 : 6}s ease-in-out`,
          }}
        />
        <div className="relative text-center">
          <div className="font-serif text-[26px]">{phase === 'in' ? 'Breathe in' : 'Breathe out'}</div>
          <div className="text-ink-3 tabular-nums text-[18px] mt-1">{count}</div>
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {running ? (phase === 'in' ? 'Breathe in gently for four seconds' : 'Breathe out slowly for six seconds') : 'Paused'}
      </p>
      <p className="mt-4 text-[14px] text-ink-3 text-center max-w-xs">In through the nose if comfortable, and a slow, longer breath out. Go at your own pace.</p>
      <div className="mt-4 flex items-center gap-3">
        <Button variant="secondary" size="sm" onClick={() => setRunning(!running)}>
          {running ? <PauseIcon className="size-4" /> : <Play className="size-4" />} {running ? 'Pause guide' : 'Resume'}
        </Button>
        <span className="text-[13px] text-ink-3 tabular-nums">{cycles} breath{cycles === 1 ? '' : 's'}</span>
      </div>
    </div>
  );
}

function FiveThings() {
  const [items, setItems] = useState(['', '', '', '', '']);
  return (
    <div className="rounded-3xl bg-surface border border-line/60 p-5 space-y-3">
      <p className="text-[15px] text-ink-2">Look around slowly and name five things you can see. Typing is optional; you can also just say them quietly.</p>
      {items.map((v, i) => (
        <label key={i} className="flex items-center gap-3">
          <span className={cn('size-8 shrink-0 rounded-full grid place-items-center text-[14px] font-medium', v ? 'bg-sage-strong text-white dark:text-[#10140f]' : 'bg-surface-2 text-ink-3')}>{i + 1}</span>
          <span className="sr-only">Thing {i + 1}</span>
          <input
            value={v}
            onChange={(e) => setItems(items.map((x, j) => (j === i ? e.target.value : x)))}
            className="flex-1 h-11 rounded-xl bg-surface-2/70 px-3 border border-transparent focus:border-line"
            placeholder={['A colour…', 'Something soft…', 'Something far away…', 'Something with writing…', 'Something you like…'][i]}
          />
        </label>
      ))}
    </div>
  );
}
