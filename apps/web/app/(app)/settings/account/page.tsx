import type { Account as Mine } from '@lifeos/shared';
import { get, getMe } from '@/lib/server-api';
import { Account } from './Account';

export default async function AccountPage() {
  const [{ body }, me] = await Promise.all([get<Mine>('/account'), getMe()]);
  if (!body || !me) throw new Error('Could not load your account');
  return <Account mine={body} name={me.displayName} />;
}
