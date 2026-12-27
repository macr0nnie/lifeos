'use client';
import { useRef, useState } from 'react';
import { clock, daysBetween, howOften, parseQuickAdd, parseRoutine, type IsoDate } from '@lifeos/shared';
import { shake } from '@/lib/motion';

const PRIORITY_LABEL = { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' };

export function QuickAdd({ today, forRoutines, onAdd }: { today: IsoDate; forRoutines: boolean; onAdd: (text: string) => Promise<void> }) {
  const [draft, setDraft] = useState('');
  const [empty, setEmpty] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const parsed = parseQuickAdd(draft, today);
  // Keyed by kind, so a chip pops in once when its word is recognised, not on every keystroke.
  const routine = parseRoutine(draft);
  const chips = (forRoutines ? [
    ['repeat', draft.trim() && `↻ ${howOften(routine)}`],
    ['area', routine.area && `# ${routine.area}`],
  ] : [
    ['when', parsed.dueDate && `◷ ${formatDay(parsed.dueDate, today)}${parsed.dueTime ? ` ${clock(parsed.dueTime)}` : ''}`],
    ['repeat', parsed.repeat && `↻ every ${parsed.repeat.every > 1 ? `${parsed.repeat.every} ` : ''}${parsed.repeat.unit}${parsed.repeat.every > 1 ? 's' : ''}`],
    ['project', parsed.project && `# ${parsed.project}`],
    ['priority', parsed.priority && `⚑ ${PRIORITY_LABEL[parsed.priority]}`],
  ]).filter(([, label]) => label) as [string, string][];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim()) {
      setEmpty(true);
      shake(form.current);
      return;
    }
    const text = draft;
    setDraft('');
    await onAdd(text);
  }

  return (
    <form ref={form} className="capture-box" onSubmit={submit}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span aria-hidden style={{ width: 22, height: 22, borderRadius: '50%', border: '2px dashed var(--overlay1)', flexShrink: 0 }} />
        <span className="sr-only">{forRoutines ? 'New routine' : 'New task'}</span>
        <input value={draft} onChange={(e) => { setDraft(e.target.value); setEmpty(false); }} aria-invalid={empty || undefined} placeholder={forRoutines ? 'What comes back? e.g. update resume every 3 months' : 'What needs doing?'} />
        <button type="submit" className="btn p" style={{ height: 32 }}>Add <kbd style={{ color: 'var(--on-acc)', borderColor: 'var(--on-acc)', background: 'transparent', opacity: 0.7 }}>↵</kbd></button>
      </label>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingLeft: 34, minHeight: 24 }}>
        {empty ? <span role="alert" className="err" style={{ fontSize: 12 }}>Type {forRoutines ? 'a routine' : 'a task'} first</span>
          : chips.length ? chips.map(([kind, label]) => <span key={kind} className="chip pop">{label}</span>) : (
          <span className="sub" style={{ fontSize: 12 }}>
            {forRoutines
              ? <>Say how often: <span className="m">every 2 weeks</span>, <span className="m">every tue and fri</span>, <span className="m">on the 1st</span>. Add <span className="m">#area</span> to file it.</>
              : <>Just type. Add <span className="m">fri</span>, <span className="m">tomorrow</span>, <span className="m">at 5pm</span>, <span className="m">#project</span>, <span className="m">!high</span> or <span className="m">every week</span> if you like. Only the title is needed.</>}
          </span>
        )}
      </div>
    </form>
  );
}

export function formatDay(d: IsoDate, today: IsoDate): string {
  if (d === today) return 'Today';
  const date = new Date(`${d}T12:00:00`);
  const diff = daysBetween(today, d);
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 7) return date.toLocaleDateString(undefined, { weekday: 'long' });
  return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}
