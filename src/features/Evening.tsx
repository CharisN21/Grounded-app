import { useEffect, useState } from 'react';
import { Button, DateField, Sheet, TextField, toast } from '../components/ui';
import { db, patchRecord, saveRecord } from '../lib/db';
import { alignTimestamp, emptyEvening } from '../lib/factories';
import { toLocalDate } from '../lib/date';
import type { EveningReflection } from '../lib/types';

export function EveningSheet({ open, onClose, date, edit }: { open: boolean; onClose: () => void; date?: string; edit?: EveningReflection }) {
  const [form, setForm] = useState(() => emptyEvening());
  useEffect(() => {
    if (open) setForm(edit ? { ...edit } : emptyEvening(date ?? toLocalDate()));
  }, [open, edit, date]);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const any = form.trigger || form.response || form.lesson || form.gratitude || form.tomorrowIntention;

  const save = async () => {
    const rec = alignTimestamp(form);
    if (edit) await patchRecord(db.eveningReflections, edit.id, rec);
    else await saveRecord(db.eveningReflections, rec);
    toast('Evening reflection saved');
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={edit ? 'Edit evening reflection' : 'Evening reflection'}
      footer={
        <div className="flex gap-3">
          <Button variant="ghost" onClick={onClose} className="flex-1">
            Cancel
          </Button>
          <Button onClick={save} disabled={!any} className="flex-[2]">
            Save
          </Button>
        </div>
      }
    >
      <p className="text-[14px] text-ink-3 mb-5">Two minutes, any fields you like. Blank is fine.</p>
      <div className="space-y-5">
        <TextField multiline rows={2} label="What stirred me today?" optional value={form.trigger} onChange={(v) => set('trigger', v)} />
        <TextField multiline rows={2} label="How did I respond?" optional value={form.response} onChange={(v) => set('response', v)} />
        <TextField multiline rows={2} label="One thing I learned about myself" optional value={form.lesson} onChange={(v) => set('lesson', v)} />
        <TextField multiline rows={2} label="Something I'm grateful for" optional value={form.gratitude} onChange={(v) => set('gratitude', v)} />
        <TextField label="Tomorrow I'd like to…" optional value={form.tomorrowIntention} onChange={(v) => set('tomorrowIntention', v)} />
        <DateField value={form.localDate} onChange={(v) => set('localDate', v)} max={toLocalDate()} label="Reflection for" />
      </div>
    </Sheet>
  );
}
