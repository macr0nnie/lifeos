'use client';
import { useRef, useState } from 'react';
import { byBoardOrder, type IsoDate, type Task, type TaskCreate, type TaskPatch, type TaskStatus } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { keepNewer } from '@/lib/save';
import { collapse } from '@/lib/motion';
import { created, record, removeLater, withoutDeleted } from '@/lib/undo';
import type { Notice } from '@/components/Toast';
import type { TaskActions } from './views';

/** Everything a list or board does to its tasks, with undo. Shared by Tasks and Projects. */
export function useTaskActions(tasks: Task[], setTasks: (change: (now: Task[]) => Task[]) => void, today: IsoDate | null, setNotice: (n: Notice) => void, initialId: string | null = null) {
  const [selectedId, setSelectedId] = useState(initialId);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState(0);

  const replace = (row: Task) => setTasks((ts) => ts.map((t) => (t.id === row.id ? row : t)));

  // Show the change at once; if the server refuses it, say so and reload the real list.
  async function run<T>(request: () => Promise<T>, optimistic?: () => void): Promise<T | undefined> {
    optimistic?.();
    try {
      return await request();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'That did not save');
      const fresh = await api<{ tasks: Task[] }>('/tasks').catch(() => null);
      if (fresh) setTasks(() => withoutDeleted(fresh.tasks));
    }
  }

  // One after the other, so to-dos added in quick succession keep the order they were typed in.
  const adding = useRef<Promise<unknown>>(Promise.resolve());
  async function create(body: TaskCreate): Promise<boolean> {
    const post = () => api<Task>('/tasks', { method: 'POST', body });
    const task = await run(() => {
      const mine = adding.current.then(post, post);
      adding.current = mine;
      return mine;
    });
    if (!task) return false;
    setTasks((ts) => [...ts, task]);
    setFreshId(task.id);
    setTimeout(() => setFreshId((f) => (f === task.id ? null : f)), 1300);
    created(task.title, task.id, ...inList(task));
    return true;
  }

  // Hide, restore and delete on the server, for lib/undo.
  const inList = (task: Task) => [
    () => setTasks((ts) => ts.filter((t) => t.id !== task.id)), () => setTasks((ts) => [...ts.filter((t) => t.id !== task.id), task]), () => api(`/tasks/${task.id}`, { method: 'DELETE' }),
  ] as const;
  // A late reply to an older change must not put the task back.
  const patchTask = (id: string, patch: TaskPatch) =>
    run(() => keepNewer(id, patch, () => api<Task>(`/tasks/${id}`, { method: 'PATCH', body: patch })).then((row) => { replace(row); setSavedAt(Date.now()); return true; }), () =>
      setTasks((ts) => ts.map((t) => (t.id === id ? ({ ...t, ...patch } as Task) : t))));
  const reopen = (task: Task) => run(() => api<Task>(`/tasks/${task.id}/reopen`, { method: 'POST' }).then(replace));
  async function complete(task: Task) {
    const res = await run(() => api<{ task: Task; xp: number; next: Task | null }>(`/tasks/${task.id}/complete`, { method: 'POST', body: { today } }));
    if (!res) return null;
    setTasks((ts) => [...ts.map((t) => (t.id === task.id ? res.task : t)), ...(res.next ? [res.next] : [])]);
    return res;
  }
  // Undoing a finish reopens the task at its old status and drops the repeat copy it made.
  async function unfinish(task: Task, next: Task | null) {
    await reopen(task);
    if (task.status !== 'todo' && task.status !== 'done') await patchTask(task.id, { status: task.status });
    if (next) {
      await run(() => api(`/tasks/${next.id}`, { method: 'DELETE' }));
      setTasks((ts) => ts.filter((t) => t.id !== next.id));
    }
  }
  const find = (id: string) => tasks.find((t) => t.id === id);

  const actions: TaskActions = {
    // Goes above the other cards, right under the button, and stays there after a reload.
    addCard: (card) => create({ ...card, id: crypto.randomUUID(), sortOrder: Math.min(1, ...tasks.filter((t) => t.status === card.status).map((t) => t.sortOrder ?? 1)) - 1 }),
    open: (id) => setSelectedId((cur) => (cur === id ? null : id)),
    update: (id: string, patch: TaskPatch, say?: string) => {
      const task = find(id);
      if (!task) return;
      const before = Object.fromEntries(Object.keys(patch).map((k) => [k, task[k as keyof Task] ?? null])) as TaskPatch;
      record(`Edit ${task.title}`, () => patchTask(id, before), () => patchTask(id, patch), { id, say, saved: patchTask(id, patch) });
    },
    bringTo: (moved, day) => {
      const go = (dayOf: (t: Task) => IsoDate | null) => Promise.all(moved.map((t) => patchTask(t.id, { dueDate: dayOf(t) }))).then((all) => all.every(Boolean));
      record(`Move ${moved.length} to today`, () => go((t) => t.dueDate), () => go(() => day), { saved: go(() => day) });
    },
    toggle: async (id) => {
      const task = find(id);
      if (!task) return;
      if (task.status === 'done') {
        await reopen(task);
        record(`Reopen ${task.title}`, () => complete(task), () => reopen(task), { id });
        return;
      }
      const res = await complete(task);
      if (!res) return;
      let next = res.next;
      record(`Finish ${task.title}`, () => unfinish(task, next), async () => { next = (await complete(task))?.next ?? null; }, { id, say: res.xp ? `Done: ${task.title} · +${res.xp} XP` : undefined });
    },
    move: async (id, status: TaskStatus) => {
      const task = find(id);
      if (!task || task.status === status) return;
      if (status === 'done') return actions.toggle(id);
      if (task.status !== 'done') return actions.update(id, { status });
      const go = async () => { await reopen(task); await patchTask(id, { status }); };
      await go();
      record(`Move ${task.title}`, () => complete(task), go, { id });
    },
    // Renumber the target column 1, 2, 3… and save only the cards whose place changed.
    reorder: (id, status, beforeId) => {
      const task = find(id);
      if (!task) return;
      if ((status === 'done') !== (task.status === 'done')) return void actions.move(id, status);
      const cards = tasks.filter((t) => t.status === status && t.id !== id).sort(byBoardOrder);
      const at = beforeId ? cards.findIndex((t) => t.id === beforeId) : -1;
      cards.splice(at < 0 ? cards.length : at, 0, task);
      const after: [string, TaskPatch][] = [];
      const before: [string, TaskPatch][] = [];
      cards.forEach((t, n) => {
        const moved = t.id === id && t.status !== status;
        if (t.sortOrder === n + 1 && !moved) return;
        after.push([t.id, { sortOrder: n + 1, ...(moved ? { status: status as Exclude<TaskStatus, 'done'> } : {}) }]);
        before.push([t.id, { sortOrder: t.sortOrder, ...(moved ? { status: t.status as Exclude<TaskStatus, 'done'> } : {}) }]);
      });
      if (!after.length) return;
      const apply = (list: [string, TaskPatch][]) => Promise.all(list.map(([tid, p]) => patchTask(tid, p)));
      record(`Move ${task.title}`, () => apply(before), () => apply(after), { saved: apply(after).then((all) => all.every(Boolean)) });
    },
    // The row folds away; the server delete waits 5 s for Undo (lib/undo).
    remove: async (id) => {
      const task = find(id);
      if (!task) return;
      setSelectedId(null);
      await collapse(document.querySelector(`[data-task="${id}"]`));
      removeLater(task.title, ...inList(task), id);
    },
  };

  return { run, create, find, selectedId, setSelectedId, freshId, savedAt, actions };
}
