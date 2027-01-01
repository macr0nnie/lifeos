import type { NoteText } from '@lifeos/shared';
import { SYNC_EVENT } from '../../../../lib/client-api';
import { hasClash, mergeNotes, settle, type Choice, type Piece } from './merge';

/** Where a note's text comes from and goes to. `save` fails with `status` 409 and the other text in `details` when the note changed elsewhere. */
export interface NoteStore {
  load: () => Promise<NoteText>;
  save: (body: string, version: string | null) => Promise<NoteText>;
}
export interface Shown { state: 'loading' | 'saved' | 'saving' | 'waiting' | 'clash' | 'error'; message?: string; text: string; round: number; clash?: Piece[] }
interface Draft { base: string; version: string; text: string }

const PREFIX = 'note-draft:';
const SAVE_AFTER = 800;
const RETRY = 10_000;
const LOOK_AGAIN = 5_000;
export const draftsOf = (projectId: string) => {
  const start = `${PREFIX}${projectId}:`;
  try { return Object.keys(localStorage).filter((k) => k.startsWith(start)).map((k) => k.slice(start.length)); } catch { return []; }
};

/**
 * One open note. What you type is kept on this device at once and sent a moment later. If it can't be sent, it is tried again,
 * and after a reload too. A note that changed somewhere else is merged; the same lines changed twice are never chosen for you.
 */
export class NoteSession {
  shown: Shown = { state: 'loading', text: '', round: 0 };
  private base: { body: string; version: string } | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  private sending: Promise<void> | null = null;
  private listeners = new Set<() => void>();
  private watch?: ReturnType<typeof setInterval>;
  private readonly key: string;

  constructor(projectId: string, readonly path: string, private readonly store: NoteStore) {
    this.key = `${PREFIX}${projectId}:${path}`;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  get = () => this.shown;

  async open() {
    window.addEventListener('online', this.retry);
    window.addEventListener(SYNC_EVENT, this.glance);
    this.watch = setInterval(this.glance, LOOK_AGAIN);
    const draft = this.draft();
    // Typing left over from last time shows straight away, even when LifeOS can't be reached.
    if (draft) {
      this.base = { body: draft.base, version: draft.version };
      this.show({ state: 'saving', text: draft.text, round: 1 });
      return this.send();
    }
    return this.first();
  }

  private glance = () => { if (document.visibilityState === 'visible') void this.look(); };

  private async first() {
    try {
      const note = await this.store.load();
      this.base = note;
      this.show({ state: 'saved', text: note.body, round: 1 });
    } catch (e) {
      this.show({ state: 'error', message: (e as Error).message });
    }
  }

  /** Stops watching. Anything not sent yet is sent once more, and stays on this device if that fails. */
  close() {
    clearInterval(this.watch);
    clearTimeout(this.timer);
    window.removeEventListener('online', this.retry);
    window.removeEventListener(SYNC_EVENT, this.glance);
    this.listeners.clear();
    if (this.dirty()) void this.send(true);
  }

  type(text: string) {
    if (!this.base || text === this.shown.text) return;
    this.shown = { ...this.shown, text };
    this.remember();
    if (this.shown.state === 'clash') return;
    this.show({ state: 'saving' });
    this.sendIn(SAVE_AFTER);
  }

  /** What the Sync button does to the open note: sends what is typed, or fetches what changed elsewhere. */
  async sync() {
    clearTimeout(this.timer);
    if (!this.base) return this.first();
    if (this.dirty()) await this.send(); else await this.look();
  }

  /** Sends now. True when everything typed is saved. */
  async flush() {
    clearTimeout(this.timer);
    if (this.dirty()) await this.send();
    return !this.dirty();
  }

  /** Puts an earlier text back, as an edit like any other. */
  replace(text: string) {
    if (this.shown.state === 'clash') return;
    this.type(text);
    this.show({ round: this.shown.round + 1 });
  }

  choose(choice: Choice) {
    if (!this.shown.clash) return;
    this.show({ state: 'saving', text: settle(this.shown.clash, choice), round: this.shown.round + 1, clash: undefined });
    this.remember();
    void this.send();
  }

  private retry = () => { if (this.shown.state === 'waiting') void this.send(); };
  private dirty = () => !!this.base && this.shown.text !== this.base.body;

  private sendIn(ms: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.send(), ms);
  }

  private async send(last = false): Promise<void> {
    if (this.sending) { await this.sending; if (this.dirty() && this.shown.state === 'saving') return this.send(last); return; }
    if (!this.base || this.shown.state === 'clash') return;
    this.sending = this.sendOnce(last);
    await this.sending;
    this.sending = null;
    if (this.dirty() && this.shown.state === 'saving') return this.send(last);
  }

  private async sendOnce(last: boolean) {
    const text = this.shown.text;
    try {
      this.base = await this.store.save(text, this.base!.version);
      // Google Docs may write the same note a little differently, and that is the text the next change starts from.
      if (this.shown.text === text) { this.forget(); this.show({ state: 'saved', message: undefined, text: this.base.body }); }
      else this.remember();
    } catch (e) {
      const { status, details } = e as { status?: number; details?: { body: string; version: string } };
      if (status === 409 && details) return this.join(details);
      // Deleted elsewhere while you were writing: your text is kept as a new note.
      if (status === 404) {
        try { this.base = await this.store.save(this.shown.text, null); this.forget(); return this.show({ state: 'saved' }); } catch { /* said below */ }
      }
      if (status && status < 500 && status !== 401 && status !== 429) return this.show({ state: 'error', message: `${(e as Error).message}. Your text is kept on this device.` });
      this.show({ state: 'waiting' });
      if (!last) this.sendIn(RETRY);
    }
  }

  private join(theirs: { body: string; version: string }) {
    const pieces = mergeNotes(this.base!.body, this.shown.text, theirs.body);
    this.base = theirs;
    // The draft on this device still starts from the old text, so a reload asks again instead of picking a side.
    if (hasClash(pieces)) return this.show({ state: 'clash', clash: pieces });
    if (settle(pieces) === theirs.body) { this.forget(); return this.show({ state: 'saved', text: theirs.body, round: this.shown.round + 1 }); }
    this.show({ state: 'saving', text: settle(pieces), round: this.shown.round + 1 });
    this.remember();
  }

  // Picks up edits made in Obsidian or on another device while the note is open.
  private async look() {
    if (this.shown.state !== 'saved' || this.sending) return;
    const note = await this.store.load().catch(() => null);
    if (!note || note.version === this.base!.version || this.dirty() || this.sending) return;
    this.base = note;
    this.show({ text: note.body, round: this.shown.round + 1 });
  }

  private show(change: Partial<Shown>) {
    this.shown = { ...this.shown, ...change };
    this.listeners.forEach((l) => l());
  }

  private draft(): Draft | null {
    try { return JSON.parse(localStorage.getItem(this.key) ?? 'null') as Draft | null; } catch { return null; }
  }
  private remember() {
    try { localStorage.setItem(this.key, JSON.stringify({ base: this.base!.body, version: this.base!.version, text: this.shown.text } satisfies Draft)); } catch { /* storage is full or off; the save still runs */ }
  }
  private forget() {
    try { localStorage.removeItem(this.key); } catch { /* nothing was stored */ }
  }
}

/** Sends typing that was left on this device in a note that isn't open. Returns how that ended. */
export async function sendDraft(projectId: string, path: string, store: NoteStore) {
  const note = new NoteSession(projectId, path, store);
  await note.open();
  note.close();
  return note.shown.state;
}
