import { redirect } from 'next/navigation';
import { Sidebar } from '@/components/Sidebar';
import { TopBar } from '@/components/TopBar';
import { getMe } from '@/lib/server-api';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  if (!me) redirect('/login');

  return (
    <div className="app">
      <Sidebar />
      <div className="main">
        <TopBar name={me.displayName} />
        <main className="page">{children}</main>
      </div>
    </div>
  );
}
