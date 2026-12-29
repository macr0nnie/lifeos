import type { Account as Mine, Device } from '@lifeos/shared';
import { get } from '@/lib/server-api';
import { Account } from './Account';

export default async function AccountPage() {
  const [{ body }, { body: devices }] = await Promise.all([get<Mine>('/account'), get<Device[]>('/account/devices')]);
  if (!body || !devices) throw new Error('Could not load your account');
  return <Account mine={body} signedIn={devices} />;
}
