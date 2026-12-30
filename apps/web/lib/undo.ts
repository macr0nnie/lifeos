'use client';

// Undo and redo for the current page visit. Deletes wait 5 seconds before they reach the server,
// so undoing one only puts the item back; nothing has to be re-created.
interface Step { label: string; undo: () => unknown; redo: () => unknown; id?: string }
export interface Toast { text: string; button: 'Undo' | 'Redo' | null }

const DELETE_DELAY = 5000;
const past: Step[] = [];
const future: Step[] = [];
const pending = new Set<() => Promise<void>>();
const going = new Set<string>(); // ids of what is being deleted, until the server has done it
let toast: Toast | null = null;
let hideTimer: ReturnType<typeof setTimeout> | undefined;
let queue: Promise<unknown> = Promise.resolve();
const listeners = new Set<() => void>();

export const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const getToast = () => toast;
export const hasPending = () => pending.size > 0;
/** Leaves out what is deleted here but still on the server, for a list that is read again meanwhile. */
export const withoutDeleted = <T extends { id: string }>(rows: T[]) => rows.filter((r) => !going.has(r.id));

function show(text: string, button: Toast['button'] = null) {
  toast = { text, button };
  listeners.forEach((l) => l());
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => { toast = null; listeners.forEach((l) => l()); }, DELETE_DELAY + 1000);
}
// Once an item is gone on the server, no step about it can work any more.
const drop = (s: Step) => [past, future].forEach((list) => list.splice(0, list.length, ...list.filter((x) => x !== s && !(s.id && x.id === s.id))));
const message = (e: unknown) => (e instanceof Error ? e.message : 'something went wrong');

/** Remember a change that already happened, with how to reverse it and do it again. */
export const record = (label: string, undo: () => unknown, redo: () => unknown, id?: string) => push({ label, undo, redo, id });
function push(step: Step) {
  past.push(step);
  if (past.length > 50) past.shift();
  future.length = 0;
  // An older toast's Undo button would now undo this change instead.
  clearTimeout(hideTimer);
  toast = null;
  listeners.forEach((l) => l());
}

/** Hide an item now and delete it on the server after a few seconds, unless undone first. */
export function removeLater(label: string, hide: () => void, restore: () => void, commit: () => Promise<unknown>, id?: string) {
  const { step, start } = deletion(label, hide, restore, commit, id);
  start();
  push(step);
  show(`Deleted ${label}`, 'Undo');
}
/** Remember an item that was just created. Undo deletes it, with the same wait, so redo only puts it back. */
export function created(label: string, id: string, hide: () => void, restore: () => void, commit: () => Promise<unknown>) {
  const { step } = deletion(label, hide, restore, commit, id);
  [step.label, step.undo, step.redo] = [`Add ${label}`, step.redo, step.undo];
  push(step);
  show(`Added ${label}`, 'Undo');
}
function deletion(label: string, hide: () => void, restore: () => void, commit: () => Promise<unknown>, id?: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fire = async () => {
    clearTimeout(timer);
    pending.delete(fire);
    drop(step);
    try {
      await commit();
    } catch (e) {
      restore();
      show(`Could not delete ${label}: ${message(e)}`);
    } finally {
      if (id) going.delete(id);
    }
  };
  const start = () => { hide(); pending.add(fire); if (id) going.add(id); timer = setTimeout(() => void fire(), DELETE_DELAY); };
  const step: Step = { label: `Delete ${label}`, undo: () => { clearTimeout(timer); pending.delete(fire); if (id) going.delete(id); restore(); }, redo: start, id };
  return { step, start };
}

function run(from: Step[], to: Step[], verb: 'Undone' | 'Redone') {
  queue = queue.then(async () => {
    const step = from.pop();
    if (!step) return show(verb === 'Undone' ? 'Nothing to undo' : 'Nothing to redo');
    try {
      await (verb === 'Undone' ? step.undo() : step.redo());
      to.push(step);
      show(`${verb}: ${step.label}`, verb === 'Undone' ? 'Redo' : 'Undo');
    } catch (e) {
      show(`Could not ${verb === 'Undone' ? 'undo' : 'redo'} ${step.label}: ${message(e)}`);
    }
  });
}
export const undo = () => run(past, future, 'Undone');
export const redo = () => run(future, past, 'Redone');

/** A new page or month starts a fresh history; deletes still waiting go through now. */
export function clearHistory() {
  past.length = 0;
  future.length = 0;
  return Promise.all([...pending].map((fire) => fire()));
}
