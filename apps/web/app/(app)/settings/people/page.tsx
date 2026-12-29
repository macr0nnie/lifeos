import { notFound } from 'next/navigation';
import type { Invite, Person } from '@lifeos/shared';
import { get, getMe } from '@/lib/server-api';
import { Invites } from './Invites';

export default async function PeoplePage() {
  if (!(await getMe())?.isOwner) notFound();
  const [invites, people] = await Promise.all([get<Invite[]>('/auth/invites'), get<Person[]>('/account/people')]);
  return <Invites initial={invites.body ?? []} everyone={people.body ?? []} />;
}
