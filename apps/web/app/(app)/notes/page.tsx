import type { NotesTree, VaultList } from '@lifeos/shared';
import { get, getMe } from '@/lib/server-api';
import { NotesApp } from './NotesApp';
import './notes.css';

export default async function NotesPage({ searchParams }: { searchParams: Promise<{ place?: string; open?: string }> }) {
  const { place, open } = await searchParams;
  const [{ body: tree }, me] = await Promise.all([get<NotesTree>('/vault/notes'), getMe()]);
  const editable = !!tree?.root && tree.writable;
  const list = editable ? null : await get<VaultList>('/vault');
  return <NotesApp first={tree} list={list?.body ?? null} canConnect={!!me?.isOwner} accountId={me?.id} start={place === 'drive' ? 'drive' : open ? 'vault' : undefined} />;
}
