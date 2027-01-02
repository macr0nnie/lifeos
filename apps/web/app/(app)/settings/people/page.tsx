import { notFound } from 'next/navigation';
import type { Account, Invite, Person } from '@lifeos/shared';
import { get, getMe } from '@/lib/server-api';
import { Invites } from './Invites';

export default async function PeoplePage() {
  if (!(await getMe())?.isOwner) notFound();
  const [invites, people, { body: mine }, { body: google }] = await Promise.all([get<Invite[]>('/auth/invites'), get<Person[]>('/account/people'), get<Account>('/account'), get<{ linked: boolean }>('/auth/google/settings')]);
  if (!mine) throw new Error('Could not load your account');
  return <Invites initial={invites.body ?? []} everyone={people.body ?? []} mine={mine} googleLinked={!!google?.linked} />;
}
