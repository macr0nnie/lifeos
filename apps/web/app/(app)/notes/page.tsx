import type { VaultList } from '@lifeos/shared';
import { get, getMe } from '@/lib/server-api';
import { NotesApp } from './NotesApp';
import './notes.css';

export default async function NotesPage() {
  const [{ body }, me] = await Promise.all([get<VaultList>('/vault'), getMe()]);
  return <NotesApp list={body} canConnect={!!me?.isOwner} />;
}
