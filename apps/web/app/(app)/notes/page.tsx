import type { VaultList } from '@lifeos/shared';
import { get, getMe } from '@/lib/server-api';
import { EverydayNotes, type VaultCatalog } from './EverydayNotes';
import './notes.css';

export default async function NotesPage() {
  const [{ body: catalogue }, me] = await Promise.all([get<VaultCatalog>('/vault/notes/folders'), getMe()]);
  const list = catalogue?.root && catalogue.writable ? null : (await get<VaultList>('/vault')).body;
  return <EverydayNotes key={me?.id ?? 'unknown'} catalogue={catalogue} list={list} owner={!!me?.isOwner} userId={me?.id ?? 'unknown'} />;
}
