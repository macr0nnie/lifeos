import { redirect } from 'next/navigation';
import type { Account, Preferences } from '@lifeos/shared';
import { get, getMe } from '@/lib/server-api';
import { Welcome } from './Welcome';

export default async function WelcomePage() {
  const me = await getMe();
  if (!me) redirect('/login');
  const [{ body: prefs }, { body: account }] = await Promise.all([get<Preferences>('/preferences'), get<Account>('/account')]);
  if (!prefs?.app.welcome) redirect('/');
  return <Welcome name={me.displayName} isOwner={me.isOwner} hasKey={!!account?.hasRecoveryKey} />;
}
