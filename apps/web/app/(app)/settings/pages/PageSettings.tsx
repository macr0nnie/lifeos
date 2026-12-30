'use client';
import { useState } from 'react';
import { PAGE_IDS, type AppSettings, type PageId } from '@lifeos/shared';
import { CurrencySelect } from '@/components/CurrencySelect';
import { PagePicker } from '@/components/PagePicker';
import { Toast } from '@/components/Toast';
import { useAppSettings } from '@/lib/app-settings';
import { useCalendarSettings } from '@/lib/calendar-settings';
import { showGuides } from '@/lib/guides';

export function PageSettings({ isOwner }: { isOwner: boolean }) {
  const { app, save } = useAppSettings();
  const { settings, save: saveCalendar } = useCalendarSettings();
  const [notice, setNotice] = useState('');
  // Shown at once; a failed save goes back to what the server has.
  const [draft, setDraft] = useState<Partial<AppSettings>>({});
  const now = { ...app, ...draft };
  const set = async (patch: Partial<Omit<AppSettings, 'welcome' | 'plain'>>) => {
    setDraft((d) => ({ ...d, ...patch }));
    try { await save(patch); } catch (e) { setDraft({}); setNotice((e as Error).message); }
  };
  const pages = now.pages ?? ([...PAGE_IDS] as PageId[]);

  return (
    <div className="split">
      <div className="split-main sheets">
        <header className="page-top"><div><h1>Pages</h1><p className="sub" style={{ marginBottom: 0 }}>Choose what shows in the menu. Turning a page off hides it and keeps everything in it.</p></div></header>
        <PagePicker plain={app.plain} picked={pages} isOwner={isOwner} onChange={(p) => void set({ pages: p })} />
        <section className="card" aria-labelledby="h-basics">
          <h2 id="h-basics" className="lab" style={{ margin: 0 }}>Your basics</h2>
          <div className="basics">
            <label className="field-row">Week starts on
              <select className="field" value={settings.weekStart} onChange={(e) => saveCalendar({ weekStart: Number(e.target.value) as 0 | 6 }).catch((err: Error) => setNotice(err.message))}><option value={0}>Monday</option><option value={6}>Sunday</option></select>
            </label>
            <label className="field-row">Currency<CurrencySelect value={now.currency} onChange={(currency) => void set({ currency })} /></label>
            {pages.includes('health') && <label className="field-row">Gym days a week
              <select className="field" value={now.gymDays} onChange={(e) => void set({ gymDays: Number(e.target.value) })}><option value={0}>No gym goal</option>{[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n}>{n}</option>)}</select>
            </label>}
          </div>
          {app.plain && <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => { showGuides(); setNotice('The short guides are back on every page'); }}>Show the page guides again</button>}
          <span className="sub">Changing the currency changes the sign beside your amounts. It doesn’t convert them.</span>
        </section>
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
