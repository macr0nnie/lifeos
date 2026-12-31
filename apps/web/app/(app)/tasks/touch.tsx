'use client';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarArrowUp, Plus } from 'lucide-react';
import { whenChoices, type IsoDate, type Project, type Task } from '@lifeos/shared';
import { Sheet } from '@/components/Sheet';
import { formatDay, QuickAdd } from './QuickAdd';
import type { TaskActions } from './views';

/** On a touch screen, where there is no pointer to show a row's buttons: today, tomorrow or any other day. */
export function MoveButton({ task, today, actions }: { task: Task; today: IsoDate; actions: TaskActions }) {
  const [open, setOpen] = useState(false);
  const move = (dueDate: IsoDate | null) => { setOpen(false); if (dueDate !== task.dueDate) actions.update(task.id, { dueDate }); };
  return (
    // The sheet is part of the row for React, so its taps must not open the task or start a drag.
    <span className="ln-move" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <button className="btn g icon" aria-label={`Move ${task.title}`} onClick={() => setOpen(true)}><CalendarArrowUp size={18} /></button>
      {open && (
        <Sheet label={`Move ${task.title}`} onClose={() => setOpen(false)}>
          <h2>{task.title}</h2>
          <span className="sub">{task.dueDate ? `Now: ${formatDay(task.dueDate, today)}` : 'No day yet'}</span>
          <div className="bottom-sheet-acts">
            {whenChoices(today).map((w) => <button key={w.label} className="btn" aria-pressed={task.dueDate === w.date} onClick={() => move(w.date)}>{w.label}</button>)}
          </div>
          <label className="move-day">Another day <input type="date" className="field" value={task.dueDate ?? ''} onChange={(e) => { if (e.target.value) move(e.target.value); }} /></label>
        </Sheet>
      )}
    </span>
  );
}

/** The line under the list, within reach of a thumb. It stays open, so several to-dos can be written in a row. */
export function WriteButton({ today, day, projects, onAdd }: { today: IsoDate; day?: IsoDate; projects: Project[]; onAdd: (text: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  return createPortal(
    <>
      <button className="write-btn" aria-label="Write a to-do" onClick={() => setOpen(true)}><Plus size={24} /></button>
      {open && (
        <Sheet label="Write a to-do" onClose={() => setOpen(false)}>
          <h2>To do {day ? formatDay(day, today) : 'today'}</h2>
          <QuickAdd today={today} day={day} projects={projects} onAdd={onAdd} />
        </Sheet>
      )}
    </>, document.body);
}
