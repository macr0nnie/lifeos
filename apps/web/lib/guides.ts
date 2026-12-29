import { useSyncExternalStore } from 'react';
import type { PageId } from '@lifeos/shared';

export const GUIDES: Partial<Record<PageId, { about: string; tips: string[] }>> = {
  tasks: { about: 'Everything you have to do, sorted by day.', tips: ['Type a to-do with its day or time, such as “Call mum Friday at 5pm”.', 'Press the circle when it’s done.', 'Press its name to add a note, a repeat or another day.'] },
  habits: { about: 'Things you want to do regularly, with a streak for each.', tips: ['Tick what you did today.', 'Type how often, such as “Gym 3x a week”.', 'Sick or away? A rest day keeps your streaks.'] },
  calendar: { about: 'Your events, and time set aside for your to-dos.', tips: ['Click an empty time to add an event.', 'Drag an event to move it.', 'Google Calendar can show here too. It’s optional.'] },
  reset: { about: 'A 15-minute look back and plan, once a week. Sunday works well.', tips: ['Decide what happens to things you didn’t finish.', 'Write down everything on your mind.', 'Pick up to three priorities for the week.'] },
  projects: { about: 'Bigger things that take more than one step, such as a move or a trip.', tips: ['Make a project and say what finished looks like.', 'Add its steps as tasks. They show on your Tasks page too.', 'Keep its files and notes with it.'] },
  tables: { about: 'Lists of anything, with the columns you choose.', tips: ['Start from a ready-made table, an empty one, or a file from Notion.', 'Press a column’s name to change it, or + to add one.', 'Save a view for each way you want to see the same rows.'] },
  content: { about: 'For planning videos or posts you make.', tips: ['Type an idea to save it.', 'Press it to pick a date and see its checklist.', 'Move it along until it’s published.'] },
  boards: { about: 'Pictures you want to keep, sorted into boards.', tips: ['Make a board, such as “Living room”.', 'Press + to add pictures, or drop them on the board.', 'Press a picture to add a note or tags.'] },
  learning: { about: 'Courses, videos, books and topics you want to learn.', tips: ['Paste a link or type a title to add it.', 'Press “I worked on it today” to keep track of your days.', 'Drag a topic when you start or finish it.'] },
  money: { about: 'What you spend, what you planned to spend, and what you save.', tips: ['Add an envelope for each kind of spending, such as Groceries, with a monthly amount.', 'Type what you spent, or import a file from your bank.', 'LifeOS never connects to your bank.'] },
  health: { about: 'Exercise, sleep, water and how you feel. Use only the parts you want.', tips: ['Press + on a number to type today’s.', 'Press what you did under Training.', 'Nothing here is medical advice.'] },
  meals: { about: 'Your grocery list and recipes.', tips: ['Type groceries with commas between them.', 'Save a recipe from a link, or write your own.', 'Press a recipe to send its ingredients to the grocery list.'] },
  downtime: { about: 'Shows, films, anime and manga: what you want to see, and what you finished.', tips: ['Type a title and pick a list for it.', 'Update how far you are as you go.', 'Give it a rating when you finish.'] },
};

const KEY = 'lifeos-guides-seen';
const listeners = new Set<() => void>();
const read = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
const write = (seen: string) => {
  try { localStorage.setItem(KEY, seen); } catch { /* private window: the guide comes back next time */ }
  listeners.forEach((fn) => fn());
};

export const hideGuide = (id: PageId) => write(`${read()} ${id}`.trim());
export const showGuides = () => write('');
/** Null until the browser says which guides were closed. */
export function useSeenGuides() {
  const seen = useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, read, () => null);
  return seen?.split(' ') ?? null;
}
