import { redirect } from 'next/navigation';
import { Sidebar } from '@/components/Sidebar';
import { TopBar } from '@/components/TopBar';
import { UndoBar } from '@/components/UndoBar';
import { getMe } from '@/lib/server-api';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  if (!me) redirect('/login');

  return (
    <div className="app">
      <Sidebar name={me.displayName} />
      <div className="main">
        <TopBar />
        <main className="content">{children}</main>
        <UndoBar />
      </div>
    </div>
  );
}
