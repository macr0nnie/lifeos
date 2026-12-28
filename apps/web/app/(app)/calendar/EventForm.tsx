'use client';
import { useState } from 'react';
import { addDays, clock, parseEnd, parseEvent, parseTime, toMinutes, type CalendarEvent, type EventPatch, type IsoDate } from '@lifeos/shared';

// Suggestions for the time fields; any typed time works too.
const TIMES = Array.from({ length: 96 }, (_, i) => clock(i * 15));

export type Fields = Omit<CalendarEvent, 'id' | 'sourceFile'>;

export function EventForm({ initial, onSave, onDelete, onDraft, today }: { initial: Fields; onSave: (e: EventPatch) => void; onDelete?: () => void; onDraft?: (f: Fields) => void; today?: IsoDate }) {
  const [f, setF] = useState<Fields>(initial);
  const [allDay, setAllDay] = useState(!initial.startTime);
  const [startText, setStartText] = useState(clock(initial.startTime ?? '09:00'));
  const [endText, setEndText] = useState(clock(initial.endTime ?? '10:00'));
  const set = (patch: Partial<Fields>) => { setF({ ...f, ...patch }); onDraft?.({ ...f, ...patch }); };

  // A new event also reads its day and time from the name; the fields below show what was understood.
  const from = initial.startTime ? toMinutes(initial.startTime) : null;
  const until = initial.endTime ? toMinutes(initial.endTime) : 0;
  const read = (text: string) => parseEvent(text, today!, { date: initial.date, start: from, end: from !== null && until < from ? until + 1440 : until });
  function name(title: string) {
    if (!today) return set({ title });
    const was = read(f.title);
    const now = read(title);
    set({ title, ...(now.date !== was.date ? { date: now.date } : {}) });
    if (now.start === was.start && now.end === was.end) return;
    setAllDay(now.start === null);
    if (now.start === null) return;
    setStartText(clock(now.start));
    setEndText(clock(now.end % 1440));
  }
  const title = today ? read(f.title).title : f.title;

  // Clicking or dragging on the calendar while the form is open changes only its day and times; typed text stays.
  const slot = [initial.date, initial.endDate, initial.startTime, initial.endTime].join();
  const [seen, setSeen] = useState(slot);
  if (seen !== slot) {
    setSeen(slot);
    setF({ ...f, title: today ? initial.title : f.title, date: initial.date, endDate: initial.endDate });
    setAllDay(!initial.startTime);
    if (initial.startTime) { setStartText(clock(initial.startTime)); setEndText(clock(initial.endTime ?? '10:00')); }
  }

  const start = parseTime(startText);
  const end = parseEnd(endText, start);
  const unreadable = !allDay && (!start || !end);
  const badTimes = !allDay && !unreadable && end === start;
  const overnight = !allDay && !unreadable && end! < start!;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (badTimes || unreadable || !title.trim()) return;
    onSave({
      title, date: f.date, endDate: overnight ? addDays(f.date, 1) : allDay && f.endDate && f.endDate > f.date ? f.endDate : null,
      startTime: allDay ? null : start, endTime: allDay ? null : end, notes: f.notes || null, showCountdown: f.showCountdown,
    });
  }

  return (
    <form onSubmit={submit} className="ev-form" aria-label={onDelete ? 'Edit event' : 'New event'}>
      <span className="lab">{onDelete ? 'Event' : 'New event'}</span>
      <label className="field-row"><span className="sr-only">Title</span><input className="title-input" data-autofocus onFocus={(e) => e.currentTarget.select()} required value={f.title} placeholder="What's happening?" onChange={(e) => name(e.target.value)} /></label>
      {today && (f.title.trim() && !title ? <span className="err" role="alert">Give it a name too.</span> : <span className="sub" style={{ fontSize: 12.5 }}>The name can hold the time: <span className="m">Dentist fri 3pm</span></span>)}
      <div className="details-cols">
        <div>
          <label className="field-row">Date<input className="field" type="date" required value={f.date} onChange={(e) => set({ date: e.target.value })} /></label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={allDay} onChange={() => setAllDay(!allDay)} />All day</label>
          {allDay ? (
            <label className="field-row">Last day (optional)<input className="field" type="date" min={f.date} value={f.endDate ?? ''} onChange={(e) => set({ endDate: e.target.value || null })} /></label>
          ) : (
            <div style={{ display: 'flex', gap: 8 }}>
              <label className="field-row" style={{ flex: 1 }}>Starts<input className="field m" required list="lifeos-times" autoComplete="off" placeholder="9:30" value={startText} aria-invalid={badTimes || !start}
                onChange={(e) => setStartText(e.target.value)} onBlur={() => start && setStartText(clock(start))} /></label>
              <label className="field-row" style={{ flex: 1 }}>Ends<input className="field m" required list="lifeos-times" autoComplete="off" placeholder="10:30" value={endText} aria-invalid={badTimes || !end}
                onChange={(e) => setEndText(e.target.value)} onBlur={() => end && setEndText(clock(end))} /></label>
              <datalist id="lifeos-times">{TIMES.map((t) => <option key={t} value={t} />)}</datalist>
            </div>
          )}
          {unreadable && <span className="err" role="alert">Type a time like 9:30, 930 or 9:30pm, or pick one from the list.</span>}
          {badTimes && <span className="err" role="alert">The end time must differ from the start.</span>}
          {overnight && <span className="sub" style={{ fontSize: 12.5 }}>Ends the next day at {clock(end!)}.</span>}
        </div>
        <div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={f.showCountdown} onChange={() => set({ showCountdown: !f.showCountdown })} />Count down to it on Home</label>
          <label className="field-row">Notes<textarea className="field" value={f.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></label>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="submit" className="btn p" disabled={badTimes || unreadable}>Save event</button>
        {onDelete && <button type="button" className="btn g" onClick={onDelete}>Delete</button>}
      </div>
    </form>
  );
}
