import { BadRequestException, Controller, Get, Inject, NotFoundException, Query } from '@nestjs/common';
import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import type { z } from 'zod';
import { VaultNoteQuery, type VaultList, type VaultNote } from '@lifeos/shared';
import { CONFIG, type Config } from '../config';
import { ZodPipe } from '../common/zod.pipe';

const MAX_NOTE_BYTES = 2_000_000;
const missing = () => new NotFoundException({ code: 'not_found', message: 'Note not found in the vault' });

// Dot folders (.obsidian, .trash, .git) and symlinks are never followed.
async function walk(root: string, folder = ''): Promise<string[]> {
  const entries = await readdir(resolve(root, folder), { withFileTypes: true });
  const found = await Promise.all(entries.filter((e) => !e.name.startsWith('.')).map(async (e) => {
    const path = folder + e.name;
    if (e.isDirectory()) return walk(root, `${path}/`).catch(() => []);
    return e.isFile() && /\.md$/i.test(e.name) ? [path] : [];
  }));
  return found.flat();
}

/** Reads the owner's Obsidian vault. Nothing here writes, and Docker mounts the folder read-only. */
@Controller('vault')
export class VaultController {
  private readonly dir: string;
  private readonly name: string | null;

  constructor(@Inject(CONFIG) cfg: Config) {
    this.dir = cfg.VAULT_DIR || cfg.OBSIDIAN_VAULT_PATH;
    // Obsidian names a vault after its folder; the path can be a Windows one while the API runs on Linux.
    this.name = cfg.OBSIDIAN_VAULT_PATH.split(/[\\/]/).filter(Boolean).pop() ?? null;
  }

  @Get()
  async list(): Promise<VaultList> {
    if (!this.name) return { vault: null, notes: [] };
    const notes = await walk(this.dir).catch(() => {
      throw new NotFoundException({ code: 'not_found', message: 'The vault folder can’t be read. Check OBSIDIAN_VAULT_PATH.' });
    });
    return { vault: this.name, notes: notes.sort((a, b) => a.localeCompare(b)) };
  }

  @Get('note')
  async note(@Query(new ZodPipe(VaultNoteQuery)) q: z.infer<typeof VaultNoteQuery>): Promise<VaultNote> {
    if (!this.name) throw new NotFoundException({ code: 'not_found', message: 'No Obsidian vault is connected yet. See the Notes page.' });
    if (q.vault && q.vault !== this.name) throw new NotFoundException({ code: 'not_found', message: `That note is in another vault. LifeOS reads “${this.name}”.` });
    const path = /\.md$/i.test(q.path) ? q.path : `${q.path}.md`;
    if (/[\\\0]/.test(path) || path.split('/').some((part) => !part || part.startsWith('.'))) throw missing();

    // realpath, so a symlink inside the vault can't lead out of it.
    const [root, file] = await Promise.all([realpath(this.dir), realpath(resolve(this.dir, path))]).catch(() => { throw missing(); });
    if (!file.startsWith(root + sep)) throw missing();
    const info = await stat(file);
    if (!info.isFile()) throw missing();
    if (info.size > MAX_NOTE_BYTES) throw new BadRequestException({ code: 'bad_request', message: 'That note is over 2 MB. Open it in Obsidian.' });
    return { vault: this.name, path, body: await readFile(file, 'utf8') };
  }
}
