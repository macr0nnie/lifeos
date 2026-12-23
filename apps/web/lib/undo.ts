'use client';

// Undo and redo for the current page visit. Deletes wait 5 seconds before they reach the server,
// so undoing one only puts the item back; nothing has to be re-created.
interface Step { label: string; undo: () => unknown; redo: () => unknown }
export interface Toast { text: string; button: 'Undo' | 'Redo' | null }

const DELETE_DELAY = 5000;
const past: Step[] = [];
const future: Step[] = [];
const pending = new Set<() => Promise<void>>();
let toast: Toast | null = null;
let hideTimer: ReturnType<typeof setTimeout> | undefined;
let queue: Promise<unknown> = Promise.resolve();
const listeners = new Set<() => void>();

export const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const getToast = () => toast;

function show(text: string, button: Toast['button'] = null) {
  toast = { text, button };
  listeners.forEach((l) => l());
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => { toast = null; listeners.forEach((l) => l()); }, DELETE_DELAY + 1000);
}
const drop = (s: Step) => [past, future].forEach((list) => { const i = list.indexOf(s); if (i >= 0) list.splice(i, 1); });
const message = (e: unknown) => (e instanceof Error ? e.message : 'something went wrong');

/** Remember a change that already happened, with how to reverse it and do it again. */
export const record = (label: string, undo: () => unknown, redo: () => unknown) => push({ label, undo, redo });
function push(step: Step) {
  past.push(step);
  if (past.length > 50) past.shift();
  future.length = 0;
}

/** Hide an item now and delete it on the server after a few seconds, unless undone first. */
export function removeLater(label: string, hide: () => void, restore: () => void, commit: () => Promise<unknown>) {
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
    }
  };
  const start = () => { hide(); pending.add(fire); timer = setTimeout(() => void fire(), DELETE_DELAY); };
  const step: Step = { label: `Delete ${label}`, undo: () => { clearTimeout(timer); pending.delete(fire); restore(); }, redo: start };
  start();
  push(step);
  show(`Deleted ${label}`, 'Undo');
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
