import { notFound } from 'next/navigation';
import type { Invite } from '@lifeos/shared';
import { get, getMe } from '@/lib/server-api';
import { Invites } from './Invites';

export default async function PeoplePage() {
  if (!(await getMe())?.isOwner) notFound();
  const { body } = await get<Invite[]>('/auth/invites');
  return <Invites initial={body ?? []} />;
}
