import type { Account as Mine } from '@lifeos/shared';
import { get } from '@/lib/server-api';
import { Account } from './Account';

export default async function AccountPage() {
  const { body } = await get<Mine>('/account');
  if (!body) throw new Error('Could not load your account');
  return <Account mine={body} />;
}
