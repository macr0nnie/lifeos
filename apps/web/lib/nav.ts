import {
  Calendar, Folder, GraduationCap, HeartPulse, House, NotebookText, Plug, Popcorn, Repeat, RotateCcw, Settings, SquareCheck, Utensils, Video, Wallet, type LucideIcon,
} from 'lucide-react';

/** `go` is the letter that opens the page after G. */
export interface NavItem { href: string; label: string; icon: LucideIcon; go: string }

/** The tabs at the bottom of the screen on a phone; every other page is under More. */
export const PHONE_TABS = ['/', '/tasks', '/habits', '/meals'];

export const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Today',
    items: [
      { href: '/', label: 'Home', icon: House, go: 'h' },
      { href: '/tasks', label: 'Tasks', icon: SquareCheck, go: 't' },
      { href: '/habits', label: 'Habits', icon: Repeat, go: 'b' },
      { href: '/calendar', label: 'Calendar', icon: Calendar, go: 'c' },
      { href: '/reset', label: 'Reset', icon: RotateCcw, go: 'r' },
    ],
  },
  {
    section: 'Projects',
    items: [
      { href: '/projects', label: 'Projects', icon: Folder, go: 'p' },
      { href: '/content', label: 'Content', icon: Video, go: 'o' },
      { href: '/notes', label: 'Notes', icon: NotebookText, go: 'n' },
    ],
  },
  {
    section: 'Life',
    items: [
      { href: '/learning', label: 'Learning', icon: GraduationCap, go: 'l' },
      { href: '/money', label: 'Money', icon: Wallet, go: 'm' },
      { href: '/health', label: 'Health', icon: HeartPulse, go: 'e' },
      { href: '/meals', label: 'Meals', icon: Utensils, go: 'f' },
      { href: '/downtime', label: 'Downtime', icon: Popcorn, go: 'd' },
    ],
  },
  {
    section: 'Settings',
    items: [
      { href: '/settings', label: 'Settings', icon: Settings, go: 'a' },
      { href: '/settings/connections', label: 'Connections', icon: Plug, go: 's' },
    ],
  },
];
