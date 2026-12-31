import { notFound } from 'next/navigation';
import type { Account, Invite, Person } from '@lifeos/shared';
import { get, getMe } from '@/lib/server-api';
import { Invites } from './Invites';

export default async function PeoplePage() {
  if (!(await getMe())?.isOwner) notFound();
  const [invites, people, { body: mine }] = await Promise.all([get<Invite[]>('/auth/invites'), get<Person[]>('/account/people'), get<Account>('/account')]);
  if (!mine) throw new Error('Could not load your account');
  return <Invites initial={invites.body ?? []} everyone={people.body ?? []} mine={mine} />;
}
