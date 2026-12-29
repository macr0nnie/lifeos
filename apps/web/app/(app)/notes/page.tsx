import type { NotesTree, VaultList } from '@lifeos/shared';
import { get } from '@/lib/server-api';
import { NotesApp, NotesReader } from './NotesApp';
import './notes.css';

export default async function NotesPage() {
  const { body: tree } = await get<NotesTree>('/vault/notes');
  if (tree?.root && tree.writable) return <NotesApp first={tree} />;
  const { body } = await get<VaultList>('/vault');
  return <NotesReader list={body} />;
}
