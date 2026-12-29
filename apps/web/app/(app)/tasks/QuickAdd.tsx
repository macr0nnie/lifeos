'use client';
import { useEffect, useRef, useState } from 'react';
import { clock, daysBetween, findProject, howOften, parseQuickAdd, parseRoutine, type IsoDate, type Project } from '@lifeos/shared';
import { useProjectPicks } from '@/components/projectPicks';
import { sendDraft } from '@/lib/draft';
import { shake } from '@/lib/motion';

const PRIORITY_LABEL = { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' };

interface Props {
  today: IsoDate;
  projects: Project[];
  onAdd: (text: string, time?: string) => Promise<boolean>;
  forRoutines?: boolean;
  line?: boolean; // a line in the planner instead of a box of its own
  day?: IsoDate; // the day it is written on in the week
  time?: string; // the hour clicked in the planner, used unless another is typed
  onClose?: () => void;
}

export function QuickAdd({ today, projects, onAdd, forRoutines = false, line = false, day: on, time, onClose }: Props) {
  const [draft, setDraft] = useState('');
  const [empty, setEmpty] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const { inputProps, picks } = useProjectPicks(draft, (text) => { setDraft(text); setEmpty(false); }, forRoutines ? [] : projects);
  const parsed = parseQuickAdd(draft, today, on);
  const day = parsed.dueDate ?? (time && today);
  const hour = parsed.dueTime ?? time;
  // Keyed by kind, so a chip pops in once when its word is recognised, not on every keystroke.
  const routine = parseRoutine(draft);
  const chips = (forRoutines ? [
    ['repeat', draft.trim() && `↻ ${howOften(routine)}`],
    ['area', routine.area && `# ${routine.area}`],
  ] : [
    ['when', day && `◷ ${formatDay(day, today)}${hour ? ` ${clock(hour)}` : ''}`],
    ['repeat', parsed.repeat && `↻ every ${parsed.repeat.every > 1 ? `${parsed.repeat.every} ` : ''}${parsed.repeat.unit}${parsed.repeat.every > 1 ? 's' : ''}`],
    ['project', parsed.project && `# ${findProject(projects, parsed.project)?.name ?? `${parsed.project} · new project`}`],
    ['priority', parsed.priority && `⚑ ${PRIORITY_LABEL[parsed.priority]}`],
  ]).filter(([, label]) => label) as [string, string][];

  useEffect(() => { if (time) form.current?.querySelector('input')?.focus(); }, [time]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!parsed.title) {
      setEmpty(true);
      shake(form.current);
      return;
    }
    // The hour line goes away once saved, so its text stays until then.
    if (!onClose) await sendDraft(draft, setDraft, onAdd);
    else if (await onAdd(draft, time)) onClose();
  }

  return (
    <form ref={form} className={line ? 'add-line' : 'capture-box'} onSubmit={submit}
      onBlur={(e) => { if (!draft.trim() && !e.currentTarget.contains(e.relatedTarget)) onClose?.(); }}
      onKeyDown={(e) => { if (onClose && e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <label>
        <span aria-hidden className="blank-check" />
        <input {...inputProps} aria-label={forRoutines ? 'New routine' : time ? `New task at ${clock(time)}` : on ? `New task, ${formatDay(on, today)}` : 'New task'} aria-invalid={empty || undefined} placeholder={forRoutines ? 'What comes back? e.g. update resume every 3 months' : line && !time ? 'Write a to-do' : 'What needs doing?'} />
        {(!line || draft) && <button type="submit" className={line ? 'btn p sm' : 'btn p'}>Add{!line && <kbd>↵</kbd>}</button>}
      </label>
      <div className="add-hint">
        {empty ? <span role="alert" className="err" style={{ fontSize: 12 }}>Type {forRoutines ? 'a routine' : 'a task'} first</span>
          : picks || (chips.length ? chips.map(([kind, label]) => <span key={kind} className="chip pop">{label}</span>) : (
          <span className="sub" style={{ fontSize: 12 }}>
            {forRoutines
              ? <>Say how often: <span className="m">every 2 weeks</span>, <span className="m">every tue and fri</span>, <span className="m">on the 1st</span>. Add <span className="m">#area</span> to file it.</>
              : <>Just type. Add <span className="m">fri</span>, <span className="m">tomorrow</span>, <span className="m">at 5pm</span>, <span className="m">#project</span>, <span className="m">!high</span> or <span className="m">every week</span> if you like. Only the title is needed.</>}
          </span>
        ))}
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
