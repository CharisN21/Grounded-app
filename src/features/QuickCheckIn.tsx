import { useEffect, useState } from 'react';
import { Button, Chips, DateField, Scale, Sheet, TextField, toast } from '../components/ui';
import { MOODS, TRIGGERS } from '../lib/constants';
import { db, patchRecord, saveRecord } from '../lib/db';
import { alignTimestamp, emptyEmotional } from '../lib/factories';
import { toLocalDate } from '../lib/date';
import type { EmotionalEntry } from '../lib/types';
import { EnergySlider } from './common';

/** 10–20 second check-in: mood, energy, intensity, optional trigger and comment. */
export function QuickCheckInSheet({ open, onClose, date, edit }: { open: boolean; onClose: () => void; date?: string; edit?: EmotionalEntry }) {
  const [form, setForm] = useState(() => emptyEmotional('quick'));
  useEffect(() => {
    if (open) setForm(edit ? { ...edit } : emptyEmotional('quick', date ?? toLocalDate()));
  }, [open, edit, date]);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    const rec = alignTimestamp(form);
    if (edit) await patchRecord(db.emotionalEntries, edit.id, rec);
    else await saveRecord(db.emotionalEntries, rec);
    toast(edit ? 'Check-in updated' : 'Check-in saved');
    onClose();
  };
  const hasAny = form.emotion || form.energy || form.intensity || form.triggerCategories.length || form.comment.trim();

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={edit ? 'Edit check-in' : 'How are you right now?'}
      footer={
        <div className="flex gap-3">
          <Button variant="ghost" onClick={onClose} className="flex-1">
            Cancel
          </Button>
          <Button onClick={save} disabled={!hasAny} className="flex-[2]">
            Save check-in
          </Button>
        </div>
      }
    >
      <div className="space-y-6 pt-1">
        <Chips label="Mood" options={MOODS} value={form.emotion} onChange={(v) => set('emotion', v)} size="sm" />
        <EnergySlider value={form.energy} onChange={(v) => set('energy', v)} />
        <Scale label="How intense is it?" value={form.intensity} onChange={(v) => set('intensity', v)} low="Mild" high="Very strong" />
        <Chips label="Trigger" optional multiple options={TRIGGERS} value={form.triggerCategories} onChange={(v) => set('triggerCategories', v)} size="sm" />
        <TextField label="Comment" optional value={form.comment} onChange={(v) => set('comment', v)} placeholder="A few words, if you like" />
        <DateField value={form.localDate} onChange={(v) => set('localDate', v)} max={toLocalDate()} label="Logged for" />
      </div>
    </Sheet>
  );
}
