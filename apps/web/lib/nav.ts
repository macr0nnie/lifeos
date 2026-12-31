import {
  Calendar, Folder, GraduationCap, HeartPulse, House, Images, LayoutList, NotebookText, Plug, Popcorn, Repeat, RotateCcw, Settings, SquareCheck, Table2, Utensils, Video, Wallet, type LucideIcon,
} from 'lucide-react';
import { showsPage, type AppSettings, type PageId } from '@lifeos/shared';

/** Items with an `id` can be turned off. `go` is the letter that opens the page after G. */
export interface NavItem { id?: PageId; href: string; label: string; icon: LucideIcon; go: string }

// The tabs at the bottom of the screen on a phone, best first; every other page is under More.
const PHONE_TABS = ['/', '/tasks', '/habits', '/meals'];

export const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Today',
    items: [
      { href: '/', label: 'Home', icon: House, go: 'h' },
      { id: 'tasks', href: '/tasks', label: 'Tasks', icon: SquareCheck, go: 't' },
      { id: 'habits', href: '/habits', label: 'Habits', icon: Repeat, go: 'b' },
      { id: 'calendar', href: '/calendar', label: 'Calendar', icon: Calendar, go: 'c' },
      { id: 'reset', href: '/reset', label: 'Reset', icon: RotateCcw, go: 'r' },
    ],
  },
  {
    section: 'Projects',
    items: [
      { id: 'projects', href: '/projects', label: 'Projects', icon: Folder, go: 'p' },
      { id: 'tables', href: '/tables', label: 'Tables', icon: Table2, go: 'w' },
      { id: 'content', href: '/content', label: 'Content', icon: Video, go: 'o' },
      { id: 'boards', href: '/boards', label: 'Boards', icon: Images, go: 'i' },
      { id: 'notes', href: '/notes', label: 'Notes', icon: NotebookText, go: 'n' },
    ],
  },
  {
    section: 'Life',
    items: [
      { id: 'learning', href: '/learning', label: 'Learning', icon: GraduationCap, go: 'l' },
      { id: 'money', href: '/money', label: 'Money', icon: Wallet, go: 'm' },
      { id: 'health', href: '/health', label: 'Health', icon: HeartPulse, go: 'e' },
      { id: 'meals', href: '/meals', label: 'Meals', icon: Utensils, go: 'f' },
      { id: 'downtime', href: '/downtime', label: 'Downtime', icon: Popcorn, go: 'd' },
    ],
  },
  {
    section: 'Settings',
    items: [
      { href: '/settings', label: 'Settings', icon: Settings, go: 'u' },
      { href: '/settings/pages', label: 'Pages', icon: LayoutList, go: 'a' },
      { href: '/settings/connections', label: 'Connections', icon: Plug, go: 's' },
    ],
  },
];

const named = (app: AppSettings, i: NavItem) => (i.id === 'reset' ? { ...i, label: reviewName(app) } : i);

/** The menu someone chose. Notes reads files on the computer LifeOS runs on, so only its owner has it. */
export const navFor = (app: AppSettings, isOwner: boolean) =>
  NAV.map((s) => ({ ...s, items: s.items.filter((i) => !i.id || (showsPage(app, i.id) && (isOwner || i.id !== 'notes'))).map((i) => named(app, i)) })).filter((s) => s.items.length);

export const reviewName = (app: Pick<AppSettings, 'plain'>) => (app.plain ? 'Weekly review' : 'Reset');
/** The pages in someone's menu, for search and shortcuts. */
export const pagesFor = (app: AppSettings) => navFor(app, true).flatMap((s) => s.items);

export function phoneTabs(nav: typeof NAV) {
  const items = nav.flatMap((s) => s.items).filter((i) => i.id || i.href === '/');
  const best = PHONE_TABS.flatMap((href) => items.filter((i) => i.href === href));
  const tabs = [...best, ...items.filter((i) => !best.includes(i))].slice(0, PHONE_TABS.length);
  return items.filter((i) => tabs.includes(i));
}
