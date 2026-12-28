import { describe, expect, it } from 'vitest';
import { folderKey, githubRepo, keepNote, linkKind, NoteCreate, obsidianTitle, uploadType } from './index';

describe('project links', () => {
  it('recognises GitHub repos, Figma files and other links', () => {
    expect(githubRepo('https://github.com/macr0nnie/moss-hollow')).toEqual({ owner: 'macr0nnie', repo: 'moss-hollow' });
    expect(githubRepo('https://github.com/a/b.git')).toEqual({ owner: 'a', repo: 'b' });
    expect(githubRepo('https://github.com/a/b/issues/3')).toBeNull();
    expect(githubRepo('https://github.com.evil.com/a/b')).toBeNull();
    expect(linkKind('https://www.figma.com/design/AbC123/Moss-Hollow-UI?node-id=1')).toEqual({ kind: 'figma', title: 'Moss Hollow UI' });
    expect(linkKind('https://example.com/blog/devlog/')).toEqual({ kind: 'link', title: 'example.com/blog/devlog' });
  });

  it('reads Obsidian links and refuses other schemes', () => {
    expect(obsidianTitle('obsidian://open?vault=Games&file=Moss%20Hollow%2FGDD%20v3')).toBe('GDD v3');
    expect(obsidianTitle('https://example.com')).toBeNull();
    const note = { id: '7f1c4a4e-8a0c-4a7c-9a4c-3d1f2e9b6a10', projectId: '7f1c4a4e-8a0c-4a7c-9a4c-3d1f2e9b6a11', source: 'obsidian', title: 'GDD' };
    expect(NoteCreate.safeParse({ ...note, url: 'obsidian://open?vault=G&file=GDD' }).success).toBe(true);
    expect(NoteCreate.safeParse({ ...note, url: 'javascript:alert(1)' }).success).toBe(false);
  });

  it('reads Keep notes from Takeout and skips trashed ones', () => {
    expect(keepNote({ title: 'Rug pattern', textContent: 'Moss and acorn border', labels: [{ name: 'room' }] })).toEqual({ title: 'Rug pattern', body: 'Moss and acorn border\n\n#room' });
    expect(keepNote({ title: '', listContent: [{ text: 'Milk', isChecked: true }, { text: 'Eggs' }] })).toEqual({ title: '- [x] Milk', body: '- [x] Milk\n- [ ] Eggs' });
    expect(keepNote({ title: 'Old', textContent: 'x', isTrashed: true })).toBeNull();
    expect(keepNote('nope')).toBeNull();
  });
});

describe('uploads', () => {
  it('allows only listed types whose first bytes match', () => {
    const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(12).fill(0x41)]);
    expect(uploadType('plan.pdf', bytes(0x25, 0x50, 0x44, 0x46))).toBe('application/pdf');
    expect(uploadType('shot.PNG', bytes(0x89, 0x50, 0x4e, 0x47))).toBe('image/png');
    expect(uploadType('fake.png', bytes(0x25, 0x50, 0x44, 0x46))).toBeNull();
    expect(uploadType('GDD.md', new TextEncoder().encode('# Title'))).toBe('text/markdown');
    expect(uploadType('bin.txt', new Uint8Array([0x41, 0, 0x42]))).toBeNull();
    expect(uploadType('icon.svg', new TextEncoder().encode('<svg/>'))).toBeNull();
    expect(uploadType('run.exe', bytes(0x4d, 0x5a))).toBeNull();
  });
});

describe('folderKey', () => {
  it('matches a folder to a project whose name a folder can’t hold', () => {
    expect(folderKey('Moss: Hollow?')).toBe(folderKey('moss  hollow'));
    expect(folderKey('A/B')).toBe('a b');
    expect(folderKey('..')).toBe('');
    expect(folderKey('v1.2')).not.toBe(folderKey('v12'));
  });
});
