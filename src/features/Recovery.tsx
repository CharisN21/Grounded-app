import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { useInertShell, Button, Chips, DateField, TextField, toast } from '../components/ui';
import { MOODS, TRIGGERS, URGES } from '../lib/constants';
import { db, patchRecord, saveRecord } from '../lib/db';
import { alignTimestamp, emptyEmotional } from '../lib/factories';
import { toLocalDate } from '../lib/date';
import type { EmotionalEntry } from '../lib/types';
import { SafetyNotice, StepDots } from './common';

type Form = ReturnType<typeof emptyEmotional>;

const STEPS = [
  { title: 'Stop and acknowledge', body: 'Something happened that went against what you intended. Naming it honestly is the first step back, and it is enough for now.' },
  { title: 'Step away if you need to', body: 'If the environment is still pulling at you, change it: another room, outside, phone in a drawer, lights on.' },
  { title: 'Speak to yourself kindly', body: 'Avoid insults and labels. "I acted against my values" is accurate. "I am hopeless" is not. You are someone who is practising, and practice includes setbacks.' },
  { title: 'Return to what anchors you', body: 'If it is meaningful to you, return to prayer or Scripture. Not as a penalty, but to come back to the relationship.' },
  { title: 'Understand and protect', body: 'Look at what led up to it, so you can make one small change.' },
  { title: 'Repair and resume', body: 'Consider whether anyone else was affected, then choose one small way to resume your day.' },
];

export function RecoveryFlow({ onClose, date, edit }: { onClose: () => void; date?: string; edit?: EmotionalEntry }) {
  const [step, setStep] = useState(edit ? 4 : 0);
  const [form, setForm] = useState<Form>(() => (edit ? { ...edit } : emptyEmotional('recovery', date ?? toLocalDate())));
  const headingRef = useRef<HTMLHeadingElement>(null);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  useInertShell(true);

  useEffect(() => headingRef.current?.focus(), [step]);
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const save = async () => {
    const rec = alignTimestamp(form);
    if (edit) await patchRecord(db.emotionalEntries, edit.id, rec);
    else await saveRecord(db.emotionalEntries, rec);
    toast('Saved. You have returned. That is what counts.');
    onClose();
  };

  const last = step === STEPS.length - 1;
  const s = STEPS[step];

  return (
    <div className="fixed inset-0 z-50 bg-gradient-to-b from-clay-soft/70 via-bg to-bg flex flex-col sheet-in" role="dialog" aria-modal="true" aria-labelledby="recovery-heading">
      <div className="flex items-center justify-between px-4 sm:px-8 pt-4 safe-top">
        <StepDots total={STEPS.length} current={step} labels={STEPS.map((x) => x.title)} />
        <button onClick={onClose} className="size-11 grid place-items-center rounded-full text-ink-2 hover:bg-surface-2" aria-label="Close">
          <X className="size-5" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-xl px-5 sm:px-8 py-6">
          {step === 0 && (
            <div className="mb-8">
              <p className="text-[13px] uppercase tracking-[0.1em] text-ink-3 mb-2">Return, don't restart.</p>
              <p className="font-serif text-[22px] leading-snug text-ink-2">A setback does not erase everything you've practised.</p>
            </div>
          )}
          <p className="text-[13px] text-ink-3 mb-1 tabular-nums">
            {step + 1} of {STEPS.length}
          </p>
          <h2 id="recovery-heading" ref={headingRef} tabIndex={-1} className="font-serif text-[30px] leading-tight mb-4 focus:outline-none">
            {s.title}
          </h2>
          <p className="text-[17px] leading-relaxed text-ink-2 mb-7">{s.body}</p>

          <div className="space-y-6">
            {step === 0 && (
              <>
                <TextField multiline label="What happened, in a sentence" optional value={form.whatHappened} onChange={(v) => set('whatHappened', v)} hint="Keep it general. No explicit details or names are needed." />
                <Chips label="Which of these was involved?" optional multiple options={URGES} value={form.urgeCategories} onChange={(v) => set('urgeCategories', v)} size="sm" />
                <Chips label="How do you feel now?" optional options={MOODS} value={form.emotion} onChange={(v) => set('emotion', v)} size="sm" />
              </>
            )}
            {step === 2 && (
              <TextField multiline label="Something kind and true I can say to myself" optional value={form.reflection} onChange={(v) => set('reflection', v)} placeholder="I'm disappointed, and I'm still committed to growing." />
            )}
            {step === 4 && (
              <>
                <Chips label="What seemed to lead up to it?" optional multiple options={TRIGGERS} value={form.triggerCategories} onChange={(v) => set('triggerCategories', v)} size="sm" />
                <TextField label="Trigger in your words" optional value={form.triggerNote} onChange={(v) => set('triggerNote', v)} />
                <TextField multiline label="One protective change" optional value={form.protectiveChange} onChange={(v) => set('protectiveChange', v)} placeholder="Phone charges outside the bedroom after 10 pm." />
              </>
            )}
            {step === 5 && (
              <>
                <Chips
                  label="Was anyone else affected?"
                  optional
                  options={[
                    { value: 'no', label: 'No' },
                    { value: 'maybe', label: 'Not sure' },
                    { value: 'yes', label: 'Yes, repair may help' },
                  ]}
                  value={form.repairNeeded}
                  onChange={(v) => set('repairNeeded', v)}
                />
                {form.repairNeeded && form.repairNeeded !== 'no' && (
                  <TextField multiline label="What might repair look like?" optional value={form.recoveryNotes} onChange={(v) => set('recoveryNotes', v)} />
                )}
                <TextField label="One small action to resume my day" value={form.resumeAction} onChange={(v) => set('resumeAction', v)} placeholder="Shower, then 10 minutes of reading." />
                <DateField value={form.localDate} onChange={(v) => set('localDate', v)} max={toLocalDate()} label="This was on" />
                <SafetyNotice compact />
              </>
            )}
          </div>
        </div>
      </div>
      <div className="border-t border-line/70 px-4 sm:px-8 py-3.5 safe-bottom">
        <div className="mx-auto max-w-xl flex items-center gap-3">
          {step > 0 && (
            <Button variant="ghost" onClick={() => setStep(step - 1)}>
              <ArrowLeft className="size-4" /> Back
            </Button>
          )}
          <div className="flex-1" />
          {last ? (
            <Button size="lg" onClick={save}>
              Save & continue my day
            </Button>
          ) : (
            <Button size="lg" onClick={() => setStep(step + 1)}>
              Next <ArrowRight className="size-4" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
