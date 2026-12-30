'use client';
import { useState } from 'react';
import { parseRoutine, type AreaPatch, type IsoDate, type Routine, type RoutineArea, type RoutinePatch } from '@lifeos/shared';
import type { Notice } from '@/components/Toast';
import { api } from '@/lib/client-api';
import { keepNewer } from '@/lib/save';
import { created, record, removeLater, undo, withoutDeleted } from '@/lib/undo';

export interface RoutineData { routines: Routine[]; areas: RoutineArea[] }
export type Opened = { kind: 'routine' | 'area'; id: string } | null;
export type RoutineStore = ReturnType<typeof useRoutines>;

const squash = (s: string) => s.toLowerCase().replace(/[\s-]+/g, '');

export function useRoutines(initial: RoutineData, today: IsoDate | null, notify: (n: Notice) => void) {
  const [routines, setRoutines] = useState(initial.routines);
  const [areas, setAreas] = useState(initial.areas);
  const [opened, setOpened] = useState<Opened>(null);

  const replace = (row: Routine) => setRoutines((rs) => rs.map((r) => (r.id === row.id ? row : r)));
  const replaceArea = (row: RoutineArea) => setAreas((as) => as.map((a) => (a.id === row.id ? row : a)));

  // If the server refuses a change, say so and reload the real list.
  async function run<T>(request: () => Promise<T>): Promise<T | undefined> {
    try {
      return await request();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'That did not save');
      const fresh = await api<RoutineData>('/routines').catch(() => null);
      if (fresh) { setRoutines(withoutDeleted(fresh.routines)); setAreas(withoutDeleted(fresh.areas)); }
    }
  }

  const patch = (id: string, p: RoutinePatch) => {
    setRoutines((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));
    return run(() => keepNewer(id, p, () => api<Routine>(`/routines/${id}`, { method: 'PATCH', body: p })).then(replace));
  };
  const patchArea = (id: string, p: AreaPatch) => {
    setAreas((as) => as.map((a) => (a.id === id ? { ...a, ...p } : a)));
    return run(() => keepNewer(id, p, () => api<RoutineArea>(`/routine-areas/${id}`, { method: 'PATCH', body: p })).then(replaceArea));
  };
  const listed = (row: Routine) => [
    () => setRoutines((rs) => rs.filter((r) => r.id !== row.id)), () => setRoutines((rs) => [...rs.filter((r) => r.id !== row.id), row]), () => api(`/routines/${row.id}`, { method: 'DELETE' }),
  ] as const;
  const listedArea = (row: RoutineArea) => [
    () => setAreas((as) => as.filter((a) => a.id !== row.id)), () => setAreas((as) => [...as.filter((a) => a.id !== row.id), row]), () => api(`/routine-areas/${row.id}`, { method: 'DELETE' }),
  ] as const;

  async function addArea(name: string) {
    const area = await run(() => api<RoutineArea>('/routine-areas', { method: 'POST', body: { id: crypto.randomUUID(), name } }));
    if (!area) return null;
    setAreas((as) => [...as, area]);
    created(area.name, area.id, ...listedArea(area));
    return area.id;
  }

  async function add(text: string, inArea?: string): Promise<boolean> {
    const { area, name, everyDays, weekdays, monthDay } = parseRoutine(text);
    if (!name) return false;
    const known = area && areas.find((a) => squash(a.name).startsWith(squash(area)));
    const areaId = inArea ?? (known ? known.id : area ? await addArea(area[0]!.toUpperCase() + area.slice(1)) : null);
    const routine = await run(() => api<Routine>('/routines', { method: 'POST', body: { id: crypto.randomUUID(), name, areaId, everyDays, weekdays, monthDay } }));
    if (!routine) return false;
    setRoutines((rs) => [...rs, routine]);
    created(routine.name, routine.id, ...listed(routine));
    return true;
  }

  function update(id: string, p: RoutinePatch) {
    const routine = routines.find((r) => r.id === id);
    if (!routine) return;
    // A new schedule replaces an earlier snooze.
    const next = 'everyDays' in p || 'weekdays' in p || 'monthDay' in p ? { ...p, movedTo: null } : p;
    const before = Object.fromEntries(Object.keys(next).map((k) => [k, routine[k as keyof RoutinePatch]])) as RoutinePatch;
    void patch(id, next);
    record(`Edit ${routine.name}`, () => patch(id, before), () => patch(id, next), id);
  }

  const markDone = (id: string) => run(() => api<Routine>(`/routines/${id}/done`, { method: 'POST', body: { today } }).then((row) => { replace(row); return row; }));
  const unmark = (id: string, movedTo: IsoDate | null) => run(() => api<Routine>(`/routines/${id}/undo-done`, { method: 'POST', body: { day: today, movedTo } }).then(replace));

  // Ticks a routine for today; ticking it again takes that back.
  async function toggle(id: string) {
    const routine = routines.find((r) => r.id === id);
    if (!routine) return;
    if (routine.lastDoneOn === today) {
      await unmark(id, null);
      record(`Not done: ${routine.name}`, () => markDone(id), () => unmark(id, null), id);
      return;
    }
    if (!(await markDone(id))) return;
    record(`Done: ${routine.name}`, () => unmark(id, routine.movedTo), () => markDone(id), id);
    notify({ text: `Done: ${routine.name}`, action: { label: 'Undo', run: undo } });
  }

  // Moves it to another day and offers Undo.
  function move(id: string, movedTo: IsoDate, label: string) {
    update(id, { movedTo });
    notify({ text: label, action: { label: 'Undo', run: undo } });
  }

  function remove(id: string) {
    const routine = routines.find((r) => r.id === id);
    if (!routine) return;
    setOpened(null);
    removeLater(routine.name, ...listed(routine), id);
  }

  function updateArea(id: string, p: AreaPatch) {
    const area = areas.find((a) => a.id === id);
    if (!area) return;
    const before = Object.fromEntries(Object.keys(p).map((k) => [k, area[k as keyof AreaPatch]])) as AreaPatch;
    void patchArea(id, p);
    record(`Edit ${area.name}`, () => patchArea(id, before), () => patchArea(id, p), id);
  }

  function removeArea(id: string) {
    const area = areas.find((a) => a.id === id);
    if (!area) return;
    setOpened(null);
    removeLater(area.name, ...listedArea(area), id);
  }

  return { routines, areas, opened, setOpened, add, update, toggle, move, remove, addArea, updateArea, removeArea };
}
