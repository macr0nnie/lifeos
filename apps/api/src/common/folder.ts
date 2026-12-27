import { readdir, realpath, stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

/** Every file under a mounted folder, as paths relative to it. Dot folders (.obsidian, .trash, .git) and symlinks are never followed. */
export async function walk(root: string, folder = ''): Promise<string[]> {
  const entries = await readdir(resolve(root, folder), { withFileTypes: true });
  const found = await Promise.all(entries.filter((e) => !e.name.startsWith('.')).map(async (e) => {
    const path = folder + e.name;
    if (e.isDirectory()) return walk(root, `${path}/`).catch(() => []);
    return e.isFile() ? [path] : [];
  }));
  return found.flat();
}

export const plainPath = (path: string) => !/[\\\0]/.test(path) && path.split('/').every((part) => part && !part.startsWith('.'));

/** The real location and size of a file inside `root`, or null when it is missing or leads out of it (realpath catches symlinks). */
export async function fileInside(root: string, path: string) {
  if (!plainPath(path)) return null;
  try {
    const [base, file] = await Promise.all([realpath(root), realpath(resolve(root, path))]);
    const info = await stat(file);
    return file.startsWith(base + sep) && info.isFile() ? { file, size: info.size } : null;
  } catch {
    return null;
  }
}
