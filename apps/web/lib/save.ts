/** Runs a save and says what went wrong when it fails, the same way on every page. */
export const saver = (notify: (text: string) => void) => async (request: () => Promise<unknown>): Promise<boolean> => {
  try { await request(); return true; } catch (e) { notify(e instanceof Error ? e.message : 'That did not save'); return false; }
};

/** Shows a change before the server has it, and takes it back when the save fails. */
export async function shownFirst<T>(show: () => void, request: () => Promise<T>, takeBack: () => void) {
  show();
  try { return await request(); } catch (e) { takeBack(); throw e; }
}

/** The old values of what `change` sets, so taking it back leaves newer edits alone. */
export const before = <T extends object>(row: T, change: Partial<T>) =>
  Object.fromEntries((Object.keys(change) as (keyof T)[]).map((k) => [k, row[k]])) as Partial<T>;

const sent = new Map<string, { change: object; waiting: number }>();
/** Saves a change to an item and answers with the item, keeping other changes to it that are still on their way. */
export async function keepNewer<T extends object>(id: string, change: object, request: () => Promise<T>): Promise<T> {
  const edits = sent.get(id) ?? { change: {}, waiting: 0 };
  sent.set(id, edits);
  edits.change = { ...edits.change, ...change };
  edits.waiting++;
  try {
    const row = await request();
    return { ...row, ...edits.change };
  } catch (e) {
    edits.change = {};
    throw e;
  } finally {
    if (!--edits.waiting) sent.delete(id);
  }
}
