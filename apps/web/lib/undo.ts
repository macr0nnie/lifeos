'use client';

// Undo and redo for the current page visit. Deletes wait 5 seconds before they reach the server,
// so undoing one only puts the item back; nothing has to be re-created.
interface Step { label: string; undo: () => unknown; redo: () => unknown; id?: string }
export interface Message { id: string; text: string; button: 'Undo' | 'Redo' | null; run: () => void }

const DELETE_DELAY = 5000;
const past: Step[] = [];
const future: Step[] = [];
const pending = new Set<() => Promise<void>>();
const going = new Set<string>(); // ids of what is being deleted, until the server has done it
const SHOWN_AT_ONCE = 3;
const NONE: Message[] = [];
let messages = NONE;
const hideTimers = new Map<string, ReturnType<typeof setTimeout>>();
let count = 0;
let queue: Promise<unknown> = Promise.resolve();
const listeners = new Set<() => void>();

export const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const getMessages = () => messages;
export const noMessages = () => NONE;
export const hasPending = () => pending.size > 0;
/** Leaves out what is deleted here but still on the server, for a list that is read again meanwhile. */
export const withoutDeleted = <T extends { id: string }>(rows: T[]) => rows.filter((r) => !going.has(r.id));

function set(next: Message[]) {
  messages = next.length ? next : NONE;
  listeners.forEach((l) => l());
}
function hide(id: string) {
  clearTimeout(hideTimers.get(id));
  hideTimers.delete(id);
  if (messages.some((m) => m.id === id)) set(messages.filter((m) => m.id !== id));
}
// Each change has its own message with its own Undo, so a newer change doesn't take away the Undo of a delete.
function show(text: string, button: Message['button'] = null, step?: Step) {
  const id = step ? keyOf(step) : 'note';
  clearTimeout(hideTimers.get(id));
  hideTimers.set(id, setTimeout(() => hide(id), DELETE_DELAY + 1000));
  set([...messages.filter((m) => m.id !== id), { id, text, button, run: () => (button === 'Redo' ? redo : undo)(step) }].slice(-SHOWN_AT_ONCE));
}
const keys = new WeakMap<Step, string>();
// Two changes to the same item share one message: only the newest can be undone first.
function keyOf(step: Step) {
  if (step.id) return step.id;
  if (!keys.has(step)) keys.set(step, `step-${++count}`);
  return keys.get(step)!;
}
// Once an item is gone on the server, no step about it can work any more.
const drop = (s: Step) => [past, future].forEach((list) => list.splice(0, list.length, ...list.filter((x) => x !== s && !(s.id && x.id === s.id))));
const message = (e: unknown) => (e instanceof Error ? e.message : 'something went wrong');

const DONE: Record<string, string> = { Archive: 'Archived', Change: 'Changed', Delete: 'Deleted', Edit: 'Changed', Finish: 'Done:', Move: 'Moved', Rename: 'Renamed', Reopen: 'Reopened', Unarchive: 'Brought back', Unplan: 'Took off the plan:' };
/**
 * Remember a change, with how to reverse it and do it again, and offer Undo for it.
 * `say` replaces the message; false shows none, for ticks that a second tap takes back.
 * With `saved`, the message waits until the change is on the server, so it never sits next to an error.
 */
export function record(label: string, undo: () => unknown, redo: () => unknown, { id, say = label.replace(/^\w+/, (verb) => DONE[verb] ?? verb), saved }: { id?: string; say?: string | false; saved?: Promise<unknown> } = {}) {
  const step = { label, undo, redo, id };
  push(step);
  if (say) void Promise.resolve(saved ?? true).then((ok) => { if (ok && past.includes(step)) show(say, 'Undo', step); });
}
function push(step: Step) {
  past.push(step);
  if (past.length > 50) past.shift();
  future.length = 0;
  if (step.id) hide(step.id);
}

/** Hide an item now and delete it on the server after a few seconds, unless undone first. */
export function removeLater(label: string, hide: () => void, restore: () => void, commit: () => Promise<unknown>, id?: string) {
  const { step, start } = deletion(label, hide, restore, commit, id);
  start();
  push(step);
  show(`Deleted ${label}`, 'Undo', step);
}
/** Remember an item that was just created. Undo deletes it, with the same wait, so redo only puts it back. */
export function created(label: string, id: string, hide: () => void, restore: () => void, commit: () => Promise<unknown>) {
  const { step } = deletion(label, hide, restore, commit, id);
  [step.label, step.undo, step.redo] = [`Add ${label}`, step.redo, step.undo];
  push(step);
  show(`Added ${label}`, 'Undo', step);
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
      show(`Could not delete ${label}: ${message(e)}`, null, step);
    } finally {
      if (id) going.delete(id);
    }
  };
  const start = () => { hide(); pending.add(fire); if (id) going.add(id); timer = setTimeout(() => void fire(), DELETE_DELAY); };
  const step: Step = { label: `Delete ${label}`, undo: () => { clearTimeout(timer); pending.delete(fire); if (id) going.delete(id); restore(); }, redo: start, id };
  return { step, start };
}

function run(from: Step[], to: Step[], verb: 'Undone' | 'Redone', which?: Step) {
  queue = queue.then(async () => {
    const at = which ? from.indexOf(which) : from.length - 1;
    const step = from.splice(at, at < 0 ? 0 : 1)[0];
    if (!step) return show(verb === 'Undone' ? 'Nothing to undo' : 'Nothing to redo');
    try {
      await (verb === 'Undone' ? step.undo() : step.redo());
      to.push(step);
      show(`${verb}: ${step.label}`, verb === 'Undone' ? 'Redo' : 'Undo', step);
    } catch (e) {
      show(`Could not ${verb === 'Undone' ? 'undo' : 'redo'} ${step.label}: ${message(e)}`, null, step);
    }
  });
}
export const undo = (step?: Step) => run(past, future, 'Undone', step);
export const redo = (step?: Step) => run(future, past, 'Redone', step);

/** A new page or month starts a fresh history; deletes still waiting go through now. */
export function clearHistory() {
  past.length = 0;
  future.length = 0;
  return Promise.all([...pending].map((fire) => fire()));
}
