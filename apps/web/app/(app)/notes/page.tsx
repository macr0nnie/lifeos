import type { NotesTree, VaultList } from '@lifeos/shared';
import { get, getMe } from '@/lib/server-api';
import { NotesApp, NotesReader } from './NotesApp';
import './notes.css';

export default async function NotesPage() {
  const { body: tree } = await get<NotesTree>('/vault/notes');
  if (tree?.root && tree.writable) return <NotesApp first={tree} />;
  const [{ body }, me] = await Promise.all([get<VaultList>('/vault'), getMe()]);
  return <NotesReader list={body} canConnect={!!me?.isOwner} />;
}
