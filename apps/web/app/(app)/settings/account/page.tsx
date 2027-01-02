import type { Account as Mine, Device } from '@lifeos/shared';
import { get, getMe } from '@/lib/server-api';
import { Account } from './Account';

export default async function AccountPage({searchParams}:{searchParams:Promise<{google?:string}>}) {
  const [{ body }, { body: devices }, me,{body:google}] = await Promise.all([get<Mine>('/account'), get<Device[]>('/account/devices'), getMe(),get<{enabled:boolean;linked:boolean}>('/auth/google/settings')]);
  if (!body || !devices || !me) throw new Error('Could not load your account');
  return <Account mine={body} name={me.displayName} signedIn={devices} google={google??{enabled:false,linked:false}} googleResult={(await searchParams).google} />;
}
