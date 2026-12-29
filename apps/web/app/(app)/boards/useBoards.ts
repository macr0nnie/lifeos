'use client';
import { useEffect, useState } from 'react';
import type { Board, BoardsData, Pin } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { removeLater } from '@/lib/undo';

const newest = (a: Pin, b: Pin) => b.createdAt.localeCompare(a.createdAt);

export function useBoards(onError: (message: string) => void) {
  const [data, setData] = useState<BoardsData | null>(null);
  const fail = (e: unknown) => onError(e instanceof Error ? e.message : 'That did not save');
  useEffect(() => { api<BoardsData>('/boards').then(setData, (e: Error) => onError(e.message)); }, [onError]);

  const run = async (request: () => Promise<void>) => { try { await request(); } catch (e) { fail(e); } };
  const setPins = (f: (xs: Pin[]) => Pin[]) => setData((d) => d && { ...d, pins: f(d.pins) });
  const setBoards = (f: (xs: Board[]) => Board[]) => setData((d) => d && { ...d, boards: f(d.boards) });
  const putPin = (p: Pin) => setPins((xs) => [...xs.filter((x) => x.id !== p.id), p].sort(newest));

  return {
    data, run, putPin,
    async addBoard(name: string, projectId: string | null = null) {
      const row = await api<Board>('/boards', { method: 'POST', body: { id: crypto.randomUUID(), name, projectId } });
      setBoards((xs) => [...xs.filter((x) => x.id !== row.id), row]);
      return row;
    },
    renameBoard: (b: Board, name: string) => run(async () => {
      const row = await api<Board>(`/boards/${b.id}`, { method: 'PATCH', body: { name } });
      setBoards((xs) => xs.map((x) => (x.id === b.id ? row : x)));
    }),
    removeBoard(b: Board) {
      const its = data!.pins.filter((p) => p.boardId === b.id);
      removeLater(`board ${b.name}`,
        () => { setBoards((xs) => xs.filter((x) => x.id !== b.id)); setPins((xs) => xs.filter((p) => p.boardId !== b.id)); },
        () => { setBoards((xs) => [...xs.filter((x) => x.id !== b.id), b]); its.forEach(putPin); },
        () => api(`/boards/${b.id}`, { method: 'DELETE' }));
    },
    savePin: (id: string, body: Partial<Pin>) => run(async () => putPin(await api<Pin>(`/pins/${id}`, { method: 'PATCH', body }))),
    removePin: (p: Pin) => removeLater(p.title, () => setPins((xs) => xs.filter((x) => x.id !== p.id)), () => putPin(p), () => api(`/pins/${p.id}`, { method: 'DELETE' })),
  };
}
export type Boards = ReturnType<typeof useBoards>;
