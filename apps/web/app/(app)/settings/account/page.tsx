import type { Account as Mine, Device } from '@lifeos/shared';
import { get, getMe } from '@/lib/server-api';
import { Account } from './Account';

export default async function AccountPage() {
  const [{ body }, { body: devices }, me] = await Promise.all([get<Mine>('/account'), get<Device[]>('/account/devices'), getMe()]);
  if (!body || !devices || !me) throw new Error('Could not load your account');
  return <Account mine={body} name={me.displayName} signedIn={devices} />;
}
