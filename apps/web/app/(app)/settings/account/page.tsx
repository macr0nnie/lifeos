import { get } from '@/lib/server-api';
import { Account } from './Account';

export default async function AccountPage() {
  const { body } = await get<{ isOwner: boolean; hasRecoveryKey: boolean }>('/account');
  return <Account isOwner={body?.isOwner ?? false} hadKey={body?.hasRecoveryKey ?? false} />;
}
