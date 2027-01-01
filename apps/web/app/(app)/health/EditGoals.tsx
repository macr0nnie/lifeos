'use client';
import { useState } from 'react';
import { formatDuration, HealthGoals, parseDuration } from '@lifeos/shared';
import { useAppSettings } from '@/lib/app-settings';

const FIELDS = [
  { key: 'sleep', name: 'Sleep a night', time: true },
  { key: 'steps', name: 'Steps a day', time: false },
  { key: 'screen', name: 'Screen time, at most', time: true },
  { key: 'exercise', name: 'Exercise minutes a day', time: false },
] as const;

/** The numbers you aim for. They are saved with your account, so every device shows the same ones. */
export function EditGoals({ close, say }: { close: () => void; say: (text: string) => void }) {
  const { app, save } = useAppSettings();
  const [saving, setSaving] = useState(false);
  return (
    <form className="aim-widget" aria-labelledby="h-goals" onKeyDown={(e) => { if (e.key === 'Escape') close(); }} onSubmit={async (e) => {
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      const goals = HealthGoals.safeParse(Object.fromEntries(FIELDS.map(({ key, time }) => { const text = String(form.get(key)).trim(); return [key, time ? parseDuration(text) : Number(text.replace(/,/g, ''))]; })));
      if (!goals.success) return say(`Check “${FIELDS.find((f) => f.key === goals.error.issues[0]?.path[0])?.name}”`);
      setSaving(true);
      try {
        await save({ goals: goals.data, gymDays: Number(form.get('gymDays')) });
        say('Goals saved');
        close();
      } catch (err) { say((err as Error).message); setSaving(false); }
    }}>
      <h2 id="h-goals">Your goals</h2>
      <div className="aim-fields">
        {FIELDS.map(({ key, name, time }) => <label key={key}>{name}<input className="field" name={key} required defaultValue={time ? formatDuration(app.goals[key]) : app.goals[key]} inputMode={time ? undefined : 'numeric'} /></label>)}
        <label>Workout days a week<select className="field" name="gymDays" defaultValue={app.gymDays}><option value={0}>No workout goal</option>{[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n}>{n}</option>)}</select></label>
      </div>
      <div className="w-row"><button className="btn p" disabled={saving}>Save goals</button><button className="btn g" type="button" onClick={close}>Cancel</button></div>
    </form>
  );
}

