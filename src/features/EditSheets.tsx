import { useEffect, useState } from 'react';
import { Button, Chips, DateField, Scale, Sheet, TextField, toast } from '../components/ui';
import { ALTERNATIVES, INTENTIONS, MOODS, RECOVERY_RESULTS, RECOVERY_TIMES, SPIRITUAL, TRIGGERS, URGES } from '../lib/constants';
import { db, patchRecord, saveRecord } from '../lib/db';
import { alignTimestamp, emptyCheckIn } from '../lib/factories';
import { toLocalDate } from '../lib/date';
import type { DailyCheckIn, PauseSession } from '../lib/types';
import { EnergySlider } from './common';

/** Add a check-in for a past day, or edit an existing one. */
export function CheckInSheet({ open, onClose, edit, date }: { open: boolean; onClose: () => void; edit?: DailyCheckIn; date?: string }) {
  const [form, setForm] = useState(() => emptyCheckIn());
  useEffect(() => {
    if (open) setForm(edit ? { ...edit } : emptyCheckIn(date ?? toLocalDate()));
  }, [open, edit, date]);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const save = async () => {
    const rec = alignTimestamp(form);
    if (edit) await patchRecord(db.checkIns, edit.id, rec);
    else await saveRecord(db.checkIns, rec);
    toast('Check-in saved');
    onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={edit ? 'Edit daily check-in' : 'Add a daily check-in'}
      footer={
        <div className="flex gap-3">
          <Button variant="ghost" onClick={onClose} className="flex-1">
            Cancel
          </Button>
          <Button onClick={save} className="flex-[2]">
            Save
          </Button>
        </div>
      }
    >
      <div className="space-y-6 pt-1">
        <DateField value={form.localDate} onChange={(v) => set('localDate', v)} max={toLocalDate()} label="Day" />
        <Chips label="How were you arriving?" options={MOODS} value={form.mood} onChange={(v) => set('mood', v)} size="sm" />
        <EnergySlider value={form.energy} onChange={(v) => set('energy', v)} />
        <Chips label="Intention" optional options={INTENTIONS} value={form.intention} onChange={(v) => set('intention', v)} size="sm" />
        <TextField label="Notes" optional value={form.intentionNotes} onChange={(v) => set('intentionNotes', v)} />
        <Chips label="Space for God" optional options={SPIRITUAL} value={form.spiritualityStatus} onChange={(v) => set('spiritualityStatus', v)} size="sm" />
        {form.spiritualityStatus !== 'private' && <TextField multiline rows={2} label="Reflection" optional value={form.spiritualityNotes} onChange={(v) => set('spiritualityNotes', v)} />}
      </div>
    </Sheet>
  );
}

export function PauseEditSheet({ open, onClose, edit }: { open: boolean; onClose: () => void; edit?: PauseSession }) {
  const [form, setForm] = useState<PauseSession | null>(null);
  useEffect(() => {
    if (open && edit) setForm({ ...edit });
  }, [open, edit]);
  if (!form) return null;
  const set = <K extends keyof PauseSession>(k: K, v: PauseSession[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const save = async () => {
    await patchRecord(db.pauseSessions, form.id, alignTimestamp(form));
    toast('PAUSE updated');
    onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      wide
      title="Edit PAUSE"
      footer={
        <div className="flex gap-3">
          <Button variant="ghost" onClick={onClose} className="flex-1">
            Cancel
          </Button>
          <Button onClick={save} className="flex-[2]">
            Save
          </Button>
        </div>
      }
    >
      <div className="space-y-6 pt-1">
        <Chips label="Feeling" options={MOODS} value={form.emotion} onChange={(v) => set('emotion', v)} size="sm" />
        <Chips label="Trigger" options={TRIGGERS} value={form.trigger} onChange={(v) => set('trigger', v)} size="sm" />
        <Scale label="Intensity before" value={form.intensityBefore} onChange={(v) => set('intensityBefore', v)} low="Mild" high="Very strong" />
        <Chips label="Urge" options={URGES} value={form.urge} onChange={(v) => set('urge', v)} size="sm" />
        <Chips label="What I did instead" multiple options={ALTERNATIVES} value={form.selectedAlternativeAction} onChange={(v) => set('selectedAlternativeAction', v)} size="sm" />
        <Scale label="Intensity after" value={form.intensityAfter} onChange={(v) => set('intensityAfter', v)} low="Mild" high="Very strong" />
        <Chips label="Did it help?" options={RECOVERY_RESULTS} value={form.recoveryStatus} onChange={(v) => set('recoveryStatus', v)} size="sm" />
        <Chips label="Recovery time" options={RECOVERY_TIMES} value={form.recoveryDuration} onChange={(v) => set('recoveryDuration', v)} size="sm" />
        <TextField label="What I returned to" value={form.followUpAction} onChange={(v) => set('followUpAction', v)} />
        <TextField multiline label="Notes" value={form.notes} onChange={(v) => set('notes', v)} />
        <DateField value={form.localDate} onChange={(v) => set('localDate', v)} max={toLocalDate()} />
      </div>
    </Sheet>
  );
}
