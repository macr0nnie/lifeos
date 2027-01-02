import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { access, mkdir, readdir, readFile, realpath, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { and, desc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { linkFinder, linksIn, MAX_NOTE, NOTE_TILES, noteStart, noteTitle, plainWords, searchWords, typeByName, uploadType, type NoteFound, type NoteSave, type NotesFile, type NotesTree, type NoteText, type NoteVersion } from '@lifeos/shared';
import { CONFIG, DB, type Config } from '../config';
import { isOwner } from '../auth/session.service';
import { fileInside } from '../common/folder';
import type { Upload } from '../common/uploads';

const { projects, noteVersions: versions, projectTables: tables, tableRows: rows } = schema;
const KEEP_VERSIONS = 30;
const VERSION_EVERY_MS = 10 * 60_000;
const FOUND = 50;
const versionOf = (body: string) => createHash('sha256').update(body).digest('hex');
const missing = () => new NotFoundException({ code: 'not_found', message: 'That note is not there any more' });
export const refuse = (message: string) => new BadRequestException({ code: 'bad_request', message });
const taken = () => new ConflictException({ code: 'conflict', message: 'There is already something with that name' });
const exists = (path: string) => stat(path).then(() => true, () => false);
const isNote = (path: string) => /\.md$/i.test(path);
const under = (path: string, from: string) => path === from || path.startsWith(`${from}/`);
const renamed = (path: string, from: string, to: string) => to + path.slice(from.length);

/** The part of the vault a page works in: a project's folder, or '' for all of it. Paths are relative to it, and no write leaves it. */
export interface Place { userId: string; folder: string }
/** Where a note's earlier versions are kept: with the project whose folder it is in, so both pages show the same ones. */
export interface Home { projectId: string | null; path: string }

/** Reads and writes notes in the mounted Obsidian vault, for the owner of this LifeOS only: `tree` and `base` check that, and every other way to a file goes through them. */
@Injectable()
export class VaultFiles {
  readonly name: string | null;
  private readonly vault: string;
  private readonly texts = new Map<string, { at: number; body: string }>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) cfg: Config) {
    this.vault = cfg.VAULT_DIR || cfg.OBSIDIAN_VAULT_PATH;
    this.name = cfg.OBSIDIAN_VAULT_PATH.split(/[\\/]/).filter(Boolean).pop() ?? null;
  }

  async tree({ userId, folder }: Place, withFiles = true): Promise<Pick<NotesTree, 'root' | 'writable' | 'folders' | 'files'>> {
    if (!this.name || !(await this.mayUse(userId))) return { root: null, writable: false, folders: [], files: [] };
    const writable = await access(this.vault, constants.W_OK).then(() => true, () => false);
    // A project's folder may not be made yet, but a vault that can't be read must not look like an empty one.
    const { folders, files } = await this.scan(resolve(this.vault, folder), withFiles).catch((e: NodeJS.ErrnoException) => {
      if (!withFiles || (folder && e.code === 'ENOENT')) return { folders: [], files: [] };
      throw refuse('The vault folder can’t be read right now');
    });
    return { root: this.name, writable, folders, files };
  }

  async read(place: Place, path: string): Promise<NoteText> {
    const found = await fileInside(await this.base(place), path);
    if (!found) throw missing();
    if (found.size > MAX_NOTE) throw refuse('That note is over 2 MB. Open it in Obsidian.');
    const body = await readFile(found.file, 'utf8');
    return { path, body, version: versionOf(body) };
  }

  async raw(place: Place, path: string) {
    const found = await fileInside(await this.base(place), path);
    const type = typeByName(path);
    if (!found || !type) throw missing();
    return { file: found.file, type };
  }

  async save(place: Place, b: z.infer<typeof NoteSave>): Promise<NoteText> {
    const base = await this.base(place);
    return this.oneAtATime(async () => {
      if (b.version === null) {
        await writeFile(await this.target(base, b.path), b.body, { flag: 'wx' }).catch((e: NodeJS.ErrnoException) => { throw e.code === 'EEXIST' ? taken() : e; });
        return { path: b.path, body: b.body, version: versionOf(b.body) };
      }
      const found = await fileInside(base, b.path);
      if (!found) throw missing();
      const old = await readFile(found.file, 'utf8');
      if (versionOf(old) !== b.version) {
        throw new ConflictException({ code: 'conflict', message: 'This note changed somewhere else', details: { body: old, version: versionOf(old) } });
      }
      if (old !== b.body) {
        await this.keep(place.userId, await this.home(place, b.path), old);
        await writeFile(found.file, b.body);
      }
      return { path: b.path, body: b.body, version: versionOf(b.body) };
    });
  }

  async addFolder(place: Place, path: string) {
    await mkdir(await this.target(await this.base(place), path)).catch((e: NodeJS.ErrnoException) => { throw e.code === 'EEXIST' ? taken() : e; });
  }

  async upload(place: Place, path: string, file: Upload) {
    if (!uploadType(path, file.buffer)) throw refuse('Only PDF, images, Markdown and text files can be added');
    await writeFile(await this.target(await this.base(place), path), file.buffer, { flag: 'wx' }).catch((e: NodeJS.ErrnoException) => { throw e.code === 'EEXIST' ? taken() : e; });
  }

  async move(place: Place, from: string, to: string) {
    if (to === from) return;
    if (to.startsWith(`${from}/`)) throw refuse('A folder can’t go inside itself');
    const base = await this.base(place);
    await this.oneAtATime(async () => {
      const source = await this.inside(base, from);
      const target = await this.target(base, to);
      // On a disk that ignores case, "ideas" and "Ideas" are the same file, and that rename is fine.
      if (to.toLowerCase() !== from.toLowerCase() && await exists(target)) throw taken();
      await rename(source, target);
      await this.moved(place, from, to);
    });
  }

  /** Goes to the vault's own .trash folder, where Obsidian also puts deleted notes. Nothing is erased. */
  async remove(place: Place, path: string) {
    const base = await this.base(place);
    await this.oneAtATime(async () => {
      const from = await this.inside(base, path);
      const trash = join(this.vault, '.trash');
      await mkdir(trash, { recursive: true });
      const name = path.split('/').pop()!;
      const dot = name.lastIndexOf('.');
      const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
      let to = join(trash, name);
      for (let n = 2; await exists(to); n++) to = join(trash, `${stem} ${n}${ext}`);
      await rename(from, to);
    });
  }

  /** Notes with every word somewhere in their title, folder or text. Title matches come first, then the newest. */
  async search(place: Place, q: string): Promise<NoteFound[]> {
    const words = searchWords(q);
    const base = await this.base(place);
    const found: (NoteFound & { inTitle: boolean; at: string })[] = [];
    for (const file of (await this.scan(base, true)).files) {
      const title = file.path.toLowerCase();
      const inTitle = words.every((w) => title.includes(w));
      const body = inTitle || !isNote(file.path) ? '' : plainWords(await this.text(base, file));
      const low = body.toLowerCase();
      if (!inTitle && !words.every((w) => title.includes(w) || low.includes(w))) continue;
      const at = Math.max(0, Math.min(...words.map((w) => low.indexOf(w)).filter((i) => i >= 0), body.length) - 40);
      found.push({ path: file.path, around: body && `${at ? '…' : ''}${body.slice(at, at + 140)}${body.length > at + 140 ? '…' : ''}`, inTitle, at: file.modifiedAt });
    }
    return found.sort((a, b) => Number(b.inTitle) - Number(a.inTitle) || b.at.localeCompare(a.at)).slice(0, FOUND).map(({ path, around }) => ({ path, around }));
  }

  /** How the newest notes begin, for their tiles. */
  async starts(place: Place): Promise<NoteFound[]> {
    const base = await this.base(place);
    const newest = (await this.scan(base, true)).files.filter((f) => isNote(f.path)).sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt)).slice(0, NOTE_TILES);
    return Promise.all(newest.map(async (file) => ({ path: file.path, around: noteStart(file.path, await this.text(base, file)) })));
  }

  /** The notes that link to this one. Both sides are paths from the top of the vault. */
  async linkedFrom(userId: string, path: string): Promise<string[]> {
    const base = await this.base({ userId, folder: '' });
    const { files } = await this.scan(base, true);
    const find = linkFinder(files.map((f) => f.path));
    const out: string[] = [];
    for (const file of files) {
      if (file.path !== path && isNote(file.path) && linksIn(await this.text(base, file)).some((l) => find(file.path, l) === path)) out.push(file.path);
    }
    return out.sort((a, b) => noteTitle(a).localeCompare(noteTitle(b)));
  }

  /** What a link or picture inside the note at `from` points at, as a path from the top of the vault. */
  async find(userId: string, from: string, link: string): Promise<string> {
    const { files } = await this.scan(await this.base({ userId, folder: '' }), true);
    const path = linkFinder(files.map((f) => f.path))(from, link);
    if (!path) throw new NotFoundException({ code: 'not_found', message: `There is no note called “${noteTitle(link.split('#')[0]!)}” yet` });
    return path;
  }

  async versions(userId: string, home: Home): Promise<NoteVersion[]> {
    const ids = (await this.kept(userId, home)).map((v) => v.id);
    const found = ids.length ? await this.db.select({ id: versions.id, body: versions.body, createdAt: versions.createdAt }).from(versions).where(inArray(versions.id, ids)).orderBy(desc(versions.createdAt)) : [];
    return found.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  }

  /** The earlier versions of one note, newest first, without their text. */
  private async kept(userId: string, { projectId, path }: Home) {
    const all = await this.db.select({ id: versions.id, path: versions.path, at: versions.createdAt }).from(versions).where(this.at(userId, projectId)).orderBy(desc(versions.createdAt));
    return all.filter((v) => v.path === path);
  }

  async keep(userId: string, { projectId, path }: Home, body: string) {
    const kept = await this.kept(userId, { projectId, path });
    const [last] = kept;
    if (last && Date.now() - last.at.getTime() < VERSION_EVERY_MS) return;
    await this.db.insert(versions).values({ userId, projectId, path, body });
    const old = kept.slice(KEEP_VERSIONS - 1).map((v) => v.id);
    if (old.length) await this.db.delete(versions).where(inArray(versions.id, old));
  }

  async home(place: Place, path: string): Promise<Home> {
    const full = inVault(place, path);
    const [own] = (await this.projectFolders(place.userId)).filter((p) => p.notesIn === 'vault' && full.startsWith(`${p.folder}/`)).sort((a, b) => b.folder.length - a.folder.length || a.id.localeCompare(b.id));
    return own ? { projectId: own.id, path: full.slice(own.folder.length + 1) } : { projectId: null, path: full };
  }

  /** Earlier versions of a note, or of everything in a folder, follow it to its new place. */
  async follow(userId: string, from: Home, to: Home) {
    await this.db.transaction(async (tx) => {
      const all = await tx.select({ id: versions.id, path: versions.path }).from(versions).where(this.at(userId, from.projectId));
      for (const v of all) if (under(v.path, from.path)) await tx.update(versions).set({ projectId: to.projectId, path: renamed(v.path, from.path, to.path) }).where(eq(versions.id, v.id));
    });
  }

  /** Table rows keep pointing at their note. One that left the project's folder comes off its row. */
  async followRows(projectId: string, from: string, to: string | null) {
    const own = this.db.select({ id: tables.id }).from(tables).where(eq(tables.projectId, projectId));
    await this.db.transaction(async (tx) => {
      const all = await tx.select({ id: rows.id, notePath: rows.notePath }).from(rows).where(and(inArray(rows.tableId, own), isNotNull(rows.notePath))).for('update');
      for (const r of all) if (under(r.notePath!, from)) await tx.update(rows).set({ notePath: to === null ? null : renamed(r.notePath!, from, to) }).where(eq(rows.id, r.id));
    });
  }

  private async moved(place: Place, from: string, to: string) {
    const [old, now] = [inVault(place, from), inVault(place, to)];
    await this.follow(place.userId, await this.home(place, from), await this.home(place, to));
    const folders = await this.projectFolders(place.userId);
    for (const p of folders) {
      if (p.notesIn === 'vault' && old.startsWith(`${p.folder}/`)) await this.followRows(p.id, old.slice(p.folder.length + 1), now.startsWith(`${p.folder}/`) ? now.slice(p.folder.length + 1) : null);
    }
    for (const p of folders) if (under(p.folder, old)) await this.db.update(projects).set({ notesFolder: renamed(p.folder, old, now) }).where(eq(projects.id, p.id));
  }

  // Two saves of one note must not both read the old text before either writes.
  oneAtATime<T>(job: () => Promise<T>): Promise<T> {
    const next = this.queue.then(job, job);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private at = (userId: string, projectId: string | null) => and(eq(versions.userId, userId), projectId ? eq(versions.projectId, projectId) : isNull(versions.projectId));

  private async projectFolders(userId: string) {
    const all = await this.db.select({ id: projects.id, notesIn: projects.notesIn, folder: projects.notesFolder }).from(projects).where(eq(projects.userId, userId));
    return all.flatMap((p) => (p.folder ? [{ ...p, folder: p.folder }] : []));
  }

  private async mayUse(userId: string) {
    const [u] = await this.db.select({ isOwner }).from(schema.users).where(eq(schema.users.id, userId));
    return !!u?.isOwner;
  }

  /** The folder on disk. A project's own is made the first time it is needed. */
  private async base({ userId, folder }: Place) {
    if (!this.name || !(await this.mayUse(userId))) throw refuse('No Obsidian vault folder is set up');
    try {
      const vault = await realpath(this.vault);
      if (!folder) return vault;
      const path = resolve(this.vault, folder);
      await mkdir(path, { recursive: true });
      const real = await realpath(path);
      if (!real.startsWith(vault + sep)) throw new Error('outside the vault');
      return real;
    } catch {
      throw refuse(folder ? 'LifeOS can’t write in that folder of your vault' : 'The vault folder can’t be read. Check OBSIDIAN_VAULT_PATH.');
    }
  }

  /** An existing file or folder inside `base`. */
  private async inside(base: string, path: string) {
    const real = await realpath(resolve(base, path)).catch(() => { throw missing(); });
    if (!real.startsWith(base + sep)) throw missing();
    return real;
  }

  /** Where a new file or folder goes. Its parent has to be a real folder inside `base`, so no symlink leads out. */
  private async target(base: string, path: string) {
    const parent = await realpath(dirname(resolve(base, path))).catch(() => { throw refuse('That folder is not there any more'); });
    if (parent !== base && !parent.startsWith(base + sep)) throw missing();
    return join(parent, path.split('/').pop()!);
  }

  // shortcut: reads the whole folder each time; cache it if a vault ever holds tens of thousands of files.
  private async scan(root: string, withFiles: boolean, folder = ''): Promise<{ folders: string[]; files: NotesFile[] }> {
    const entries = (await readdir(resolve(root, folder), { withFileTypes: true })).filter((x) => !x.name.startsWith('.'));
    const found = await Promise.all(entries.map(async (e) => {
      const path = folder + e.name;
      if (e.isDirectory()) {
        const below = await this.scan(root, withFiles, `${path}/`).catch(() => ({ folders: [], files: [] }));
        return { folders: [path, ...below.folders], files: below.files };
      }
      const info = withFiles && e.isFile() ? await stat(resolve(root, path)).catch(() => null) : null;
      return { folders: [], files: info ? [{ path, sizeBytes: info.size, modifiedAt: info.mtime.toISOString() }] : [] };
    }));
    return { folders: found.flatMap((f) => f.folders), files: found.flatMap((f) => f.files) };
  }

  // Kept in memory while the file is unchanged, so searching as you type doesn't read the whole vault for each letter.
  private async text(base: string, file: NotesFile): Promise<string> {
    if (file.sizeBytes > MAX_NOTE) return '';
    const path = join(base, file.path);
    const at = Date.parse(file.modifiedAt);
    const known = this.texts.get(path);
    if (known?.at === at) return known.body;
    const body = await readFile(path, 'utf8').catch(() => '');
    this.texts.set(path, { at, body });
    return body;
  }
}

const inVault = (place: Place, path: string) => (place.folder ? `${place.folder}/${path}` : path);
