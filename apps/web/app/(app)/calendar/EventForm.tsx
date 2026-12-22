'use client';
import { useState } from 'react';
import { addDays, type CalendarEvent, type EventPatch } from '@lifeos/shared';

type Fields = Omit<CalendarEvent, 'id' | 'sourceFile'>;

export function EventForm({ initial, onSave, onDelete }: { initial: Fields; onSave: (e: EventPatch) => void; onDelete?: () => void }) {
  const [f, setF] = useState<Fields>(initial);
  const [allDay, setAllDay] = useState(!initial.startTime);
  const set = (patch: Partial<Fields>) => setF((x) => ({ ...x, ...patch }));

  const start = f.startTime ?? '09:00';
  const end = f.endTime ?? '10:00';
  const badTimes = !allDay && end === start;
  const overnight = !allDay && end < start;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (badTimes) return;
    onSave({
      title: f.title, date: f.date, endDate: overnight ? addDays(f.date, 1) : allDay && f.endDate && f.endDate > f.date ? f.endDate : null,
      startTime: allDay ? null : start, endTime: allDay ? null : end, notes: f.notes || null, showCountdown: f.showCountdown,
    });
  }

  return (
    <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }} aria-label={onDelete ? 'Edit event' : 'New event'}>
      <span className="lab">{onDelete ? 'Event' : 'New event'}</span>
      <label className="field-row"><span className="sr-only">Title</span><input className="title-input" required value={f.title} placeholder="What's happening?" onChange={(e) => set({ title: e.target.value })} /></label>
      <label className="field-row">Date<input className="field" type="date" required value={f.date} onChange={(e) => set({ date: e.target.value })} /></label>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={allDay} onChange={() => setAllDay(!allDay)} />All day</label>
      {allDay ? (
        <label className="field-row">Last day (optional)<input className="field" type="date" min={f.date} value={f.endDate ?? ''} onChange={(e) => set({ endDate: e.target.value || null })} /></label>
      ) : (
        <div style={{ display: 'flex', gap: 8 }}>
          <label className="field-row" style={{ flex: 1 }}>Starts<input className="field" type="time" required value={start} aria-invalid={badTimes} onChange={(e) => set({ startTime: e.target.value })} /></label>
          <label className="field-row" style={{ flex: 1 }}>Ends<input className="field" type="time" required value={end} aria-invalid={badTimes} onChange={(e) => set({ endTime: e.target.value })} /></label>
        </div>
      )}
      {badTimes && <span className="err" role="alert">The end time must differ from the start.</span>}
      {overnight && <span className="sub" style={{ fontSize: 12.5 }}>Ends the next day at {end}.</span>}
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={f.showCountdown} onChange={() => set({ showCountdown: !f.showCountdown })} />Count down to it on Home</label>
      <label className="field-row">Notes<textarea className="field" value={f.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></label>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="submit" className="btn p" disabled={badTimes}>Save event</button>
        {onDelete && <button type="button" className="btn g" onClick={onDelete}>Delete</button>}
      </div>
    </form>
  );
}
