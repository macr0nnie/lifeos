import { redirect } from 'next/navigation';
import { getAuthStatus } from '@/lib/server-api';
import { PasskeyCard } from './PasskeyCard';

export const metadata = { title: 'Sign in · LifeOS' };

export default async function LoginPage({searchParams}:{searchParams:Promise<{google?:string}>}) {
  const status = await getAuthStatus();
  if (status.signedIn) redirect('/');
  return (
    <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <PasskeyCard firstRun={!status.hasOwner} googleLogin={!!status.googleLogin} googleFailed={(await searchParams).google==='failed'} />
    </main>
  );
}
