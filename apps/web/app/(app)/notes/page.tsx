import type { VaultList } from '@lifeos/shared';
import { get } from '@/lib/server-api';
import { NotesApp } from './NotesApp';
import './notes.css';

export default async function NotesPage() {
  const { body } = await get<VaultList>('/vault');
  return <NotesApp list={body} />;
}
