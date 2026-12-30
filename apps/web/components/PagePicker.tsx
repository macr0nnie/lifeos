'use client';
import { Check } from 'lucide-react';
import type { PageId } from '@lifeos/shared';
import { NAV, reviewName } from '@/lib/nav';

const ABOUT: Record<PageId, string> = {
  tasks: 'To-dos for today, this week and later',
  habits: 'Things you want to do regularly',
  calendar: 'Events, and time for your tasks',
  reset: 'Look back once a week and plan the next one',
  projects: 'Bigger things with steps, files and notes',
  tables: 'Lists with your own columns, such as job applications',
  content: 'Plan videos or posts you make',
  boards: 'Collections of pictures and ideas',
  notes: 'Your Obsidian notes',
  learning: 'Courses, books and topics',
  money: 'Spending, budgets and savings',
  health: 'Workouts, sleep, water and mood',
  meals: 'Recipes and a grocery list',
  downtime: 'Shows, films, anime and manga',
};

/** `notes` reads files on the computer LifeOS runs on, so only its owner can pick it. */
export function PagePicker({ plain, picked, isOwner, onChange }: { plain: boolean; picked: PageId[]; isOwner: boolean; onChange: (pages: PageId[]) => void }) {
  return (
    <div className="page-picker" role="group" aria-label="Pages">
      {NAV.flatMap((s) => s.items).filter((i) => i.id && (isOwner || i.id !== 'notes')).map(({ id, label, icon: Icon }) => {
        const on = picked.includes(id!);
        return (
          <button key={id} type="button" className="page-pick" aria-pressed={on} onClick={() => onChange(on ? picked.filter((p) => p !== id) : [...picked, id!])}>
            <Icon size={18} aria-hidden /><span><b>{id === 'reset' ? reviewName({ plain }) : label}</b><small>{ABOUT[id!]}</small></span>{on && <Check size={16} className="page-on" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}
