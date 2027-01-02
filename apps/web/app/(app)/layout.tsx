import { Fragment } from 'react';
import { redirect } from 'next/navigation';
import { TriangleAlert } from 'lucide-react';
import { APP_DEFAULTS, backupAge, CALENDAR_DEFAULTS, type BackupStatus, type Changes, type PageLayoutRow, type Preferences } from '@lifeos/shared';
import { ResetNotice } from '@/components/ResetNotice';
import { Sidebar } from '@/components/Sidebar';
import { PageGuide } from '@/components/PageGuide';
import { LiveRefresh } from '@/components/LiveRefresh';
import { SignedOut } from '@/components/SignedOut';
import { TopBar } from '@/components/TopBar';
import { SubmitGuard } from '@/components/SubmitGuard';
import { UndoBar } from '@/components/UndoBar';
import { AppSettingsProvider } from '@/lib/app-settings';
import { CalendarSettingsProvider } from '@/lib/calendar-settings';
import { get, getMe } from '@/lib/server-api';
import { PageLayoutsProvider } from './layouts';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [me, { body: changes }] = await Promise.all([getMe(), get<Changes>('/changes')]);
  if (!me || !changes) redirect('/login');
  const [prefs, { body: layouts }, { body: backup }, { body: reset }] = await Promise.all([get<Preferences>('/preferences'), get<PageLayoutRow[]>('/page-layouts'), get<BackupStatus>('/health/backup'), get<{ at: string | null }>('/account/reset-notice')]);
  if (prefs.body?.app.welcome) redirect('/welcome');

  return (
    <AppSettingsProvider app={prefs.body?.app ?? APP_DEFAULTS}>
    <div className="app">
      <Sidebar name={me.displayName} isOwner={me.isOwner} backup={backup} />
      <div className="main">
        <SignedOut />
        <TopBar />
        {process.env.TEST_SITE && <p className="backup-warning" role="status"><TriangleAlert size={16} aria-hidden /> <span><b>Test site.</b> This is a copy: what you enter here is not in your real LifeOS, and goes away when the copy is renewed.</span></p>}
        {backup?.stale && <p className="backup-warning" role="status"><TriangleAlert size={16} aria-hidden /> <span><b>LifeOS is not being backed up.</b> Last backup: {backupAge(backup.days)}. Check that Docker’s backup container is running.</span></p>}
        {backup?.other?.stale && <p className="backup-warning" role="status"><TriangleAlert size={16} aria-hidden /> <span><b>Your public LifeOS has no new backup here.</b> Last one: {backupAge(backup.other.days)}. Check that its server still runs.</span></p>}
        {reset?.at && <ResetNotice at={reset.at} />}
        <PageGuide />
        <main className="content">
          {/* Pages keep their own copy of what they loaded, so newer data needs a fresh page. */}
          <Fragment key={`${changes.boot}:${changes.count}`}>
            <PageLayoutsProvider initial={layouts ?? []}><CalendarSettingsProvider initial={prefs.body?.calendar ?? CALENDAR_DEFAULTS}>{children}</CalendarSettingsProvider></PageLayoutsProvider>
          </Fragment>
        </main>
        <UndoBar />
        <LiveRefresh loaded={changes} />
        <SubmitGuard />
      </div>
    </div>
    </AppSettingsProvider>
  );
}
