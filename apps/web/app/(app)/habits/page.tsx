import type { Habit, IsoDate } from '@lifeos/shared';
import { get } from '@/lib/server-api';
import { HabitsApp, type HabitsData } from './HabitsApp';
import './habits.css';
import './looks.css';

export default async function HabitsPage() {
  // The server's date only sets how far back history goes, so its time zone does not matter here.
  const res = await get<HabitsData>(`/habits?today=${new Date().toISOString().slice(0, 10)}`);
  return <HabitsApp initial={res.body ?? { habits: [] as Habit[], days: [], restDays: [] as IsoDate[] }} />;
}
