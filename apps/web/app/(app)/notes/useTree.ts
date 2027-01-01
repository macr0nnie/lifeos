import { useCallback, useEffect, useRef, useState } from 'react';
import type { NotesTree } from '@lifeos/shared';
import { api, SYNC_EVENT } from '@/lib/client-api';

const LOOK_AGAIN = 15_000;
interface Got { url: string; tree: NotesTree | null; at: Date | null; failed?: string }

/** The files of one place, looked up again every few seconds for changes made in Obsidian or Google Drive. `failed` says why the last look didn't work. */
export function useTree(url: string, first: NotesTree | null = null) {
  const start: Got = { url, tree: first, at: null };
  const [got, setGot] = useState<Got>(start);
  const now = got.url === url ? got : start;
  const wanted = useRef(url);
  useEffect(() => { wanted.current = url; }, [url]);
  const load = useCallback(async () => {
    try {
      const tree = await api<NotesTree>(url);
      if (wanted.current === url) setGot({ url, tree, at: new Date() });
    } catch (e) {
      if (wanted.current === url) setGot((g) => ({ ...(g.url === url ? g : { url, tree: null, at: null }), failed: (e as Error).message }));
      throw e;
    }
  }, [url]);
  useEffect(() => {
    const look = () => { if (document.visibilityState === 'visible') void load().catch(() => undefined); };
    look();
    const again = setInterval(look, LOOK_AGAIN);
    document.addEventListener('visibilitychange', look);
    window.addEventListener(SYNC_EVENT, look);
    return () => { clearInterval(again); document.removeEventListener('visibilitychange', look); window.removeEventListener(SYNC_EVENT, look); };
  }, [load]);
  return { ...now, load };
}
export type Place = ReturnType<typeof useTree>;
