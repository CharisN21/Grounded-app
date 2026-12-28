import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button, Chips, DateField, Scale, Sheet, TextField, toast } from '../components/ui';
import { ALTERNATIVES, MOODS, RECOVERY_RESULTS, RECOVERY_TIMES, TRIGGERS, URGES } from '../lib/constants';
import { db, patchRecord, saveRecord } from '../lib/db';
import { alignTimestamp, emptyEmotional } from '../lib/factories';
import { toLocalDate } from '../lib/date';
import { readDraft, writeDraft } from '../lib/hooks';
import type { EmotionalEntry } from '../lib/types';
import { SafetyNotice, StepDots } from './common';

export const DETAILED_DRAFT = 'detailed-entry';
const STEPS = ['What happened', 'Inside', 'Urges & response', 'What I need'];

type Form = ReturnType<typeof emptyEmotional>;

/** Expandable, four-step reflection. Every field is optional; progress is kept as a draft. */
export function DetailedEntrySheet({ open, onClose, date, edit }: { open: boolean; onClose: () => void; date?: string; edit?: EmotionalEntry }) {
  const [form, setForm] = useState<Form>(() => emptyEmotional('detailed'));
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    if (edit) setForm({ ...edit });
    else setForm(readDraft<Form>(DETAILED_DRAFT) ?? emptyEmotional('detailed', date ?? toLocalDate()));
  }, [open, edit, date]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) =>
    setForm((f) => {
      const next = { ...f, [k]: v };
      if (!edit) writeDraft(DETAILED_DRAFT, next);
      return next;
    });

  const save = async () => {
    const rec = alignTimestamp({ ...form, draft: false });
    if (edit) await patchRecord(db.emotionalEntries, edit.id, rec);
    else await saveRecord(db.emotionalEntries, rec);
    writeDraft(DETAILED_DRAFT, null);
    toast(edit ? 'Reflection updated' : 'Reflection saved');
    onClose();
  };

  const later = () => {
    if (!edit) toast('Kept as a draft. Continue any time from Today.');
    onClose();
  };

  const discard = () => {
    writeDraft(DETAILED_DRAFT, null);
    onClose();
  };

  const last = step === STEPS.length - 1;

  return (
    <Sheet
      open={open}
      onClose={later}
      wide
      title={edit ? 'Edit reflection' : 'Detailed reflection'}
      footer={
        <div className="flex items-center gap-3">
          {step > 0 ? (
            <Button variant="ghost" onClick={() => setStep(step - 1)} aria-label="Previous step">
              <ArrowLeft className="size-4" /> Back
            </Button>
          ) : (
            <Button variant="ghost" onClick={edit ? onClose : later}>
              {edit ? 'Cancel' : 'Save for later'}
            </Button>
          )}
          <div className="flex-1 flex justify-center">
            <StepDots total={STEPS.length} current={step} labels={STEPS} />
          </div>
          {last ? (
            <Button onClick={save}>Save</Button>
          ) : (
            <Button onClick={() => setStep(step + 1)}>
              Next <ArrowRight className="size-4" />
            </Button>
          )}
        </div>
      }
    >
      <p className="text-[14px] text-ink-3 mb-5">
        Step {step + 1} of {STEPS.length} · {STEPS[step]}. Every question is optional. Write as little or as much as helps.
      </p>
      <div className="space-y-6">
        {step === 0 && (
          <>
            <TextField multiline label="1. What happened?" value={form.whatHappened} onChange={(v) => set('whatHappened', v)} placeholder="The situation, briefly. No names or private details needed." autoFocus />
            <Chips label="4. What triggered the feeling?" multiple options={TRIGGERS} value={form.triggerCategories} onChange={(v) => set('triggerCategories', v)} size="sm" />
            <TextField label="Trigger in your words" optional value={form.triggerNote} onChange={(v) => set('triggerNote', v)} />
            <DateField value={form.localDate} onChange={(v) => set('localDate', v)} max={toLocalDate()} label="This happened on" />
          </>
        )}
        {step === 1 && (
          <>
            <Chips label="2. What was I feeling?" options={MOODS} value={form.emotion} onChange={(v) => set('emotion', v)} size="sm" />
            <Scale label="Intensity" value={form.intensity} onChange={(v) => set('intensity', v)} low="Mild" high="Very strong" />
            <TextField multiline label="Feelings in your words" optional value={form.feelings} onChange={(v) => set('feelings', v)} />
            <TextField multiline label="3. What thoughts were going through my mind?" value={form.thoughts} onChange={(v) => set('thoughts', v)} />
          </>
        )}
        {step === 2 && (
          <>
            <Chips
              label="5. What did I feel like doing?"
              hint="Recorded privately, without judgement. You do not need to add details."
              multiple
              options={URGES}
              value={form.urgeCategories}
              onChange={(v) => set('urgeCategories', v)}
              size="sm"
            />
            <TextField multiline label="6. How did I respond?" value={form.response} onChange={(v) => set('response', v)} />
            <Chips label="Things I did that may have helped" optional multiple options={ALTERNATIVES} value={form.responseActions} onChange={(v) => set('responseActions', v)} size="sm" />
            <Chips label="Did it help?" optional options={RECOVERY_RESULTS} value={form.responseEffectiveness} onChange={(v) => set('responseEffectiveness', v)} size="sm" />
            <Chips label="How long until you felt settled?" optional options={RECOVERY_TIMES} value={form.recoveryDuration} onChange={(v) => set('recoveryDuration', v)} size="sm" />
          </>
        )}
        {step === 3 && (
          <>
            <TextField multiline label="7. What would have been a healthier response?" value={form.healthierResponse} onChange={(v) => set('healthierResponse', v)} hint="Kindly, as you'd advise a friend." />
            <TextField multiline label="8. What do I need right now?" value={form.need} onChange={(v) => set('need', v)} />
            <TextField multiline label="Anything else" optional value={form.reflection} onChange={(v) => set('reflection', v)} />
            <SafetyNotice compact />
            {!edit && (
              <button type="button" onClick={discard} className="text-[13px] text-ink-3 underline underline-offset-2">
                Discard this draft
              </button>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
