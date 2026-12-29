import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { draftsOf, NoteSession } from './session';

// A note on the server that refuses a save made from an older text, like the API.
function server(body: string) {
  const s = { body, version: 'v0', n: 0, offline: false, gone: false };
  const fail = (status?: number, details?: object) => Object.assign(new Error('no'), { status, details });
  return Object.assign(s, {
    edit(text: string) { s.body = text; s.version = `v${++s.n}`; },
    load: async () => { if (s.offline) throw fail(); return { path: 'A.md', body: s.body, version: s.version }; },
    save: async (text: string, version: string | null) => {
      if (s.offline) throw fail();
      if (version === null) s.gone = false;
      else if (s.gone) throw fail(404);
      else if (version !== s.version) throw fail(409, { body: s.body, version: s.version });
      s.body = text; s.version = `v${++s.n}`;
      return { path: 'A.md', body: text, version: s.version };
    },
  });
}

const online: (() => void)[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  const kept: Record<string, string> = {};
  const storage = Object.defineProperties(kept, {
    getItem: { value: (k: string) => kept[k] ?? null }, setItem: { value: (k: string, v: string) => { kept[k] = v; } }, removeItem: { value: (k: string) => { delete kept[k]; } },
  });
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('window', { addEventListener: (_: string, f: () => void) => online.push(f), removeEventListener: () => undefined });
  vi.stubGlobal('document', { visibilityState: 'visible' });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const start = async (s: ReturnType<typeof server>) => { const n = new NoteSession('p', 'A.md', s); await n.open(); return n; };

describe('an open note', () => {
  it('saves a moment after typing', async () => {
    const s = server('one');
    const n = await start(s);
    n.type('one two');
    expect(draftsOf('p')).toEqual(['A.md']);
    await vi.advanceTimersByTimeAsync(1000);
    expect([s.body, n.shown.state, draftsOf('p')]).toEqual(['one two', 'saved', []]);
  });

  it('keeps typing while offline, sends it later, and survives a reload in between', async () => {
    const s = server('one\n\ntwo');
    const n = await start(s);
    s.offline = true;
    n.type('one\n\ntwo\n\nthree');
    await vi.advanceTimersByTimeAsync(1000);
    expect(n.shown.state).toBe('waiting');
    n.close();
    const again = await start(s);
    expect([again.shown.text, again.shown.state]).toEqual(['one\n\ntwo\n\nthree', 'waiting']);
    s.offline = false;
    s.edit('ONE\n\ntwo');
    online.forEach((f) => f());
    await vi.advanceTimersByTimeAsync(10);
    expect([s.body, again.shown.text, again.shown.state]).toEqual(['ONE\n\ntwo\n\nthree', 'ONE\n\ntwo\n\nthree', 'saved']);
  });

  it('asks when both changed the same line, saves nothing until then, and a reload asks again', async () => {
    const s = server('line');
    let n = await start(s);
    n.type('mine');
    s.edit('theirs');
    await vi.advanceTimersByTimeAsync(20_000);
    expect([n.shown.state, s.body]).toEqual(['clash', 'theirs']);
    n.close();
    n = await start(s);
    expect([n.shown.state, s.body]).toEqual(['clash', 'theirs']);
    n.choose('both');
    await vi.advanceTimersByTimeAsync(1000);
    expect([s.body, n.shown.state, draftsOf('p')]).toEqual(['mine\n\ntheirs', 'saved', []]);
  });

  it('shows edits made elsewhere, and keeps your text when the note was deleted elsewhere', async () => {
    const s = server('one');
    const n = await start(s);
    s.edit('from Obsidian');
    await vi.advanceTimersByTimeAsync(5000);
    expect([n.shown.text, n.shown.round]).toEqual(['from Obsidian', 2]);
    s.gone = true;
    n.type('still here');
    await vi.advanceTimersByTimeAsync(1000);
    expect([s.body, s.gone, n.shown.state]).toEqual(['still here', false, 'saved']);
  });

  it('sends what was typed during a save, and on closing', async () => {
    const s = server('a');
    const n = await start(s);
    n.type('ab');
    const saving = n.flush();
    n.type('abc');
    await saving;
    await vi.advanceTimersByTimeAsync(1000);
    expect(s.body).toBe('abc');
    n.type('abcd');
    n.close();
    await vi.advanceTimersByTimeAsync(0);
    expect(s.body).toBe('abcd');
  });
});
