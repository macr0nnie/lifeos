import { BadGatewayException, BadRequestException, Controller, Get, HttpException, Inject, NotFoundException, Query } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { VaultNoteQuery, type VaultList, type VaultNote } from '@lifeos/shared';
import { CONFIG, type Config } from '../config';
import { fileInside, plainPath, walk } from '../common/folder';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { ConnectionsService } from '../connections/connections.service';

const MAX_NOTE_BYTES = 2_000_000;
const Files = z.object({ files: z.array(z.string()) });
const tooBig = () => new BadRequestException({ code: 'bad_request', message: 'That note is over 2 MB. Open it in Obsidian.' });
const missing = () => new NotFoundException({ code: 'not_found', message: 'Note not found in the vault' });

type Connected = NonNullable<Awaited<ReturnType<ConnectionsService['find']>>>;
const nameOf = (row: Connected) => (row.data as { vault: string }).vault;
const unavailable = (e: unknown) => { throw e instanceof HttpException ? e : new BadGatewayException({ code: 'upstream', message: (e as Error).message }); };

/** Reads the owner's Obsidian vault, from Obsidian itself when it is connected in Settings, else from the mounted folder. Nothing here writes. */
@Controller('vault')
export class VaultController {
  private readonly dir: string;
  private readonly name: string | null;

  constructor(@Inject(CONFIG) cfg: Config, private readonly connections: ConnectionsService) {
    this.dir = cfg.VAULT_DIR || cfg.OBSIDIAN_VAULT_PATH;
    // Obsidian names a vault after its folder; the path can be a Windows one while the API runs on Linux.
    this.name = cfg.OBSIDIAN_VAULT_PATH.split(/[\\/]/).filter(Boolean).pop() ?? null;
  }

  @Get()
  async list(@CurrentUser() u: SessionUser): Promise<VaultList> {
    const row = await this.connections.find(u.id, 'obsidian');
    if (row) return { vault: nameOf(row), notes: (await this.remoteNotes(row).catch(unavailable)).sort((a, b) => a.localeCompare(b)) };
    if (!this.name || !u.isOwner) return { vault: null, notes: [] };
    const notes = await walk(this.dir).catch(() => {
      throw new NotFoundException({ code: 'not_found', message: 'The vault folder can’t be read. Check OBSIDIAN_VAULT_PATH.' });
    });
    return { vault: this.name, notes: notes.filter((f) => /\.md$/i.test(f)).sort((a, b) => a.localeCompare(b)) };
  }

  @Get('note')
  async note(@CurrentUser() u: SessionUser, @Query(new ZodPipe(VaultNoteQuery)) q: z.infer<typeof VaultNoteQuery>): Promise<VaultNote> {
    const row = await this.connections.find(u.id, 'obsidian');
    const name = row ? nameOf(row) : u.isOwner ? this.name : null;
    if (!name) throw new NotFoundException({ code: 'not_found', message: 'No Obsidian vault is connected yet. See the Notes page.' });
    if (q.vault && q.vault !== name) throw new NotFoundException({ code: 'not_found', message: `That note is in another vault. LifeOS reads “${name}”.` });
    const path = /\.md$/i.test(q.path) ? q.path : `${q.path}.md`;
    if (!plainPath(path)) throw missing();
    if (row) return { vault: name, path, body: await this.remoteNote(row, path).catch(unavailable) };

    const found = await fileInside(this.dir, path);
    if (!found) throw missing();
    if (found.size > MAX_NOTE_BYTES) throw tooBig();
    return { vault: name, path, body: await readFile(found.file, 'utf8') };
  }

  // The plugin lists one folder at a time, so folders are read a few at once.
  private async remoteNotes(row: Connected) {
    const notes: string[] = [];
    let folders = [''];
    for (let seen = 0; folders.length; ) {
      const batch = folders.splice(0, 8);
      // shortcut: stops at 2,000 folders; page or cache the list if a vault is ever bigger.
      if ((seen += batch.length) > 2000) break;
      const found = await Promise.all(batch.map(async (folder) => {
        const reply = Files.safeParse(await (await this.connections.obsidian(row, folder)).json().catch(() => null));
        if (!reply.success) throw new Error('Obsidian sent a reply LifeOS does not understand');
        return reply.data.files.filter((f) => !f.startsWith('.')).map((f) => folder + f);
      }));
      notes.push(...found.flat().filter((f) => /\.md$/i.test(f)));
      folders = [...folders, ...found.flat().filter((f) => f.endsWith('/'))];
    }
    return notes;
  }

  private async remoteNote(row: Connected, path: string) {
    const res = await this.connections.obsidian(row, path);
    if (Number(res.headers.get('content-length')) > MAX_NOTE_BYTES) throw tooBig();
    const body = await res.text();
    if (body.length > MAX_NOTE_BYTES) throw tooBig();
    return body;
  }
}
