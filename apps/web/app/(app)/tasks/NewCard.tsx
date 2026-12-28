'use client';
import { useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { PRIORITIES, TICKET_LABELS, TICKET_TYPES, whenChoices, type IsoDate, type Milestone, type Priority, type Project, type TaskStatus, type TicketType } from '@lifeos/shared';
import { sendDraft } from '@/lib/draft';
import { shake } from '@/lib/motion';

export interface CardFields { title: string; status: Exclude<TaskStatus, 'done'>; dueDate: IsoDate | null; projectId: string | null; priority: Priority; milestoneId?: string | null; ticketType?: TicketType | null }

interface Props {
  status: CardFields['status'];
  column: string;
  today: IsoDate;
  projects: Project[];
  projectId: string | null; // the board's project filter, used unless another is picked
  project?: Project; // a project's own board: no project to pick, but its milestones and ticket types
  milestones: Milestone[];
  onAdd: (card: CardFields) => Promise<boolean>;
}

/** The New card button at the top of a board column. It turns into a blank card: name it, click the rest. */
export function NewCard(props: Props) {
  const [open, setOpen] = useState(false);
  if (open) return <Blank {...props} onClose={() => setOpen(false)} />;
  return <button className="btn g sm new-card-btn" aria-label={`New card in ${props.column}`} onClick={() => setOpen(true)}><Plus size={14} /> New card</button>;
}

function Blank({ status, column, today, projects, projectId, project: own, milestones, onAdd, onClose }: Props & { onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState(own ? 'Someday' : 'Today');
  const [project, setProject] = useState<string>();
  const [priority, setPriority] = useState<Priority>('normal');
  const open = milestones.filter((m) => !m.doneAt);
  const [milestoneId, setMilestoneId] = useState(open[0]?.id ?? '');
  const [ticketType, setTicketType] = useState<TicketType>('feature');
  const form = useRef<HTMLFormElement>(null);
  const days = whenChoices(today);
  const shownProject = project ?? projectId ?? '';

  // The text is empty again only once the save worked.
  async function save() {
    let saved = false;
    await sendDraft(title, setTitle, async (text) => {
      saved = await onAdd({ title: text.trim(), status, dueDate: days.find((d) => d.label === when)!.date, projectId: shownProject || null, priority,
        ...(own && { milestoneId: milestoneId || null, ticketType: own.tracking === 'tickets' ? ticketType : null }) });
      return saved;
    });
    return saved;
  }

  // Clicking away keeps a named card and drops an empty one. Switching to another window is not clicking away.
  async function leave(e: React.FocusEvent<HTMLFormElement>) {
    if (e.currentTarget.contains(e.relatedTarget) || !document.hasFocus()) return;
    if (title.trim() && !(await save())) return;
    if (!form.current?.contains(document.activeElement)) onClose();
  }

  return (
    <form ref={form} className="new-card" aria-label={`New card in ${column}`} tabIndex={-1} onBlur={leave}
      onSubmit={(e) => { e.preventDefault(); if (title.trim()) void save(); else shake(form.current); form.current?.querySelector('input')?.focus(); }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <input autoFocus aria-label="Card name" placeholder="Name this card" maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} />
      <div className="new-card-picks">
        {own?.tracking === 'tickets' && (
          <select aria-label="Type" value={ticketType} onChange={(e) => setTicketType(e.target.value as TicketType)}>
            {TICKET_TYPES.map((x) => <option key={x} value={x}>{TICKET_LABELS[x]}</option>)}
          </select>
        )}
        <select aria-label="When" value={when} onChange={(e) => setWhen(e.target.value)}>
          {days.map((d) => <option key={d.label}>{d.label}</option>)}
        </select>
        {!own && projects.length > 0 && (
          <select aria-label="Project" value={shownProject} onChange={(e) => setProject(e.target.value)}>
            <option value="">No project</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        {open.length > 0 && (
          <select aria-label="Milestone" value={milestoneId} onChange={(e) => setMilestoneId(e.target.value)}>
            <option value="">No milestone</option>
            {open.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        )}
        <select aria-label="Priority" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
          {PRIORITIES.map((p) => <option key={p} value={p}>{p[0]!.toUpperCase() + p.slice(1)} priority</option>)}
        </select>
      </div>
      <button type="submit" className="btn p sm">Add</button>
    </form>
  );
}
