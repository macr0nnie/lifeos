import {
  Calendar, Folder, GraduationCap, HeartPulse, House, NotebookText, Plug, Popcorn, Repeat, RotateCcw, SquareCheck, Utensils, Video, Wallet, type LucideIcon,
} from 'lucide-react';

export interface NavItem { href: string; label: string; icon: LucideIcon }

export const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Today',
    items: [
      { href: '/', label: 'Home', icon: House },
      { href: '/tasks', label: 'Tasks', icon: SquareCheck },
      { href: '/habits', label: 'Habits', icon: Repeat },
      { href: '/calendar', label: 'Calendar', icon: Calendar },
      { href: '/reset', label: 'Reset', icon: RotateCcw },
    ],
  },
  {
    section: 'Projects',
    items: [
      { href: '/projects', label: 'Projects', icon: Folder },
      { href: '/content', label: 'Content', icon: Video },
      { href: '/notes', label: 'Notes', icon: NotebookText },
    ],
  },
  {
    section: 'Life',
    items: [
      { href: '/learning', label: 'Learning', icon: GraduationCap },
      { href: '/money', label: 'Money', icon: Wallet },
      { href: '/health', label: 'Health', icon: HeartPulse },
      { href: '/meals', label: 'Meals', icon: Utensils },
      { href: '/downtime', label: 'Downtime', icon: Popcorn },
    ],
  },
  {
    section: 'Settings',
    items: [{ href: '/settings/connections', label: 'Connections', icon: Plug }],
  },
];
