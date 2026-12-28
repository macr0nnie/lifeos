import { redirect } from 'next/navigation';
import { CALENDAR_DEFAULTS, type Preferences } from '@lifeos/shared';
import { Sidebar } from '@/components/Sidebar';
import { SignedOut } from '@/components/SignedOut';
import { TopBar } from '@/components/TopBar';
import { SubmitGuard } from '@/components/SubmitGuard';
import { UndoBar } from '@/components/UndoBar';
import { CalendarSettingsProvider } from '@/lib/calendar-settings';
import { get, getMe } from '@/lib/server-api';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  if (!me) redirect('/login');
  const prefs = await get<Preferences>('/preferences');

  return (
    <div className="app">
      <Sidebar name={me.displayName} />
      <div className="main">
        <SignedOut />
        <TopBar />
        <main className="content">
          <CalendarSettingsProvider initial={prefs.body?.calendar ?? CALENDAR_DEFAULTS}>{children}</CalendarSettingsProvider>
        </main>
        <UndoBar />
        <SubmitGuard />
      </div>
    </div>
  );
}
