import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '@lifeos/db';
import type { Config } from '../src/config';
import type { SessionUser } from '../src/auth/session.service';
import type { ConnectionsService } from '../src/connections/connections.service';
import type { DriveService } from '../src/connections/drive';
import { SignInService } from '../src/connections/sign-in.service';
import { VaultFiles } from '../src/vault/vault-files';
import { VaultNotesController } from '../src/vault/vault-notes.controller';

const user: SessionUser = { id: 'test-user', displayName: 'Test', isOwner: true };
const scope = (folder: string) => Buffer.from('vault\n' + folder).toString('base64url');
let root: string;
let files: VaultFiles;
let controller: VaultNotesController;
const find = vi.fn();
const request = vi.fn();
const start = vi.fn();
const db = { select: () => ({ from: () => ({ where: async () => [{ isOwner: user.isOwner }] }) }) } as unknown as Db;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'everyday-notes-test-'));
  await mkdir(join(root, 'vault', 'Everyday'), { recursive: true });
  await mkdir(join(root, 'vault', 'Second brain'));
  await mkdir(join(root, 'outside'));
  await writeFile(join(root, 'vault', 'Everyday', 'Same.md'), 'ordinary notes');
  await writeFile(join(root, 'vault', 'Second brain', 'Same.md'), 'private second brain');
  await writeFile(join(root, 'outside', 'Outside.md'), 'outside vault');
  await symlink(join(root, 'outside'), join(root, 'vault', 'External'));
  files = new VaultFiles(db, { VAULT_DIR: join(root, 'vault'), OBSIDIAN_VAULT_PATH: join(root, 'vault') } as Config);
  find.mockReset().mockResolvedValue(null); request.mockReset(); start.mockReset();
  controller = new VaultNotesController(files, { find, getJson: request } as unknown as ConnectionsService,
    { auth: () => Promise.resolve({ authorization: 'Bearer mock' }) } as unknown as DriveService,
    { start } as unknown as SignInService);
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe('everyday notes source (only synthetic files)', () => {
  it('lists folders without note contents and only includes the selected folder in tree and search', async () => {
    expect(await controller.folders(user)).toMatchObject({ root: 'vault', folders: ['Everyday', 'Second brain'] });
    const everyday = scope('Everyday');
    expect((await controller.tree(user, everyday)).files.map(f => f.path)).toEqual(['Same.md']);
    expect((await controller.read(user, everyday, { path: 'Same.md' })).body).toBe('ordinary notes');
    expect(await controller.search(user, everyday, { q: 'private second brain' })).toEqual([]);
    await expect(controller.find(user, everyday, { from: 'Same.md', file: 'Second brain/Same' })).rejects.toThrow();
    await controller.save(user, everyday, { path: 'New.md', body: 'new note', version: null });
    expect(await readFile(join(root, 'vault', 'Everyday', 'New.md'), 'utf8')).toBe('new note');
    expect(await readFile(join(root, 'vault', 'Second brain', 'Same.md'), 'utf8')).toBe('private second brain');
  });
  it('does not create missing folders or follow a symlink out of the mounted vault', async () => {
    for (const name of ['../outside', '.obsidian', 'External', 'Missing']) {
      await expect(controller.tree(user, scope(name))).rejects.toThrow();
      await expect(async () => controller.save(user, scope(name), { path: 'New.md', body: 'not written', version: null })).rejects.toThrow();
    }
    expect(await readdir(join(root, 'outside'))).toEqual(['Outside.md']);
    expect((await readdir(join(root, 'vault'))).sort()).toEqual(['Everyday', 'External', 'Second brain']);
  });
  it('uses the documented OAuth picker folder option without broadening scopes', async () => {
    const auth = new SignInService(db, { WEB_ORIGIN: 'http://localhost:3000' } as Config, { find: async () => ({}), secretOf: () => ({ clientId: 'mock-id' }) } as unknown as ConnectionsService, {} as DriveService);
    const result = new URL((await auth.start(user.id, 'drive', { into: 'everyday-notes' })).url);
    expect(result.searchParams.get('trigger_onepick')).toBe('true');
    expect(result.searchParams.get('allow_folder_selection')).toBe('true');
    expect(result.searchParams.get('mimetypes')).toBe('application/vnd.google-apps.folder');
    expect(result.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/drive.file');
  });
  it('lists only Drive-authorized children using the signed-in account and validates ids', async () => {
    find.mockResolvedValue({ userId: user.id, status: 'connected' });
    request.mockResolvedValueOnce({ id: 'folder1', name: 'Daily', mimeType: 'application/vnd.google-apps.folder', trashed: false })
      .mockResolvedValueOnce({ files: [{ id: 'doc1', name: 'Journal', mimeType: 'application/vnd.google-apps.document' }] });
    expect(await controller.driveFolder(user, 'folder1')).toMatchObject({ id: 'folder1', name: 'Daily', files: [{ id: 'doc1' }], more: false });
    expect(find).toHaveBeenCalledWith(user.id, 'drive');
    expect(new URL(request.mock.calls[1]![1]).searchParams.get('q')).toBe("'folder1' in parents and trashed=false");
    await expect(controller.driveFolder(user, "x' or true")).rejects.toThrow();
    await controller.pickDriveFolder(user);
    expect(start).toHaveBeenCalledWith(user.id, 'drive', { into: 'everyday-notes' });
  });
});
