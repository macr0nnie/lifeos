'use client';
import {
  widgetOf,
  type CalendarEvent, type HomeLayout, type WidgetId, type EventPatch, type TaskPatch, type Envelope, type WishAlert, type XpTotals, type WishItem, type Habit, type Transaction, type IsoDate, type GoalArea, type Preferences, type Project, type Task, type Workout, type WorkoutCheckin, type YearGoal,
} from '@lifeos/shared';
import type { HabitsData } from './habits/HabitsApp';
import type { HealthData } from './useHome';
import type { DowntimeData } from './downtime/media';
import { budget } from './Budget';
import { calendar } from './MiniCalendar';
import { countdowns } from './Countdowns';
import { groceries } from './GroceriesCard';
import { goals, type GoalsData } from './Goals';
import { habits } from './HabitStyles';
import { mood } from './Mood';
import { plan } from './Plan';
import { todo } from './Todo';
import { quickNote } from './QuickNote';
import { reading } from './Reading';
import { rem, screen, stages } from './Nights';
import { sleep } from './Sleep';
import { training } from './TrainingRings';
import { upcoming } from './Upcoming';
import { water } from './Flask';
import { week } from './Week';
import { wishList } from './WishListCard';
import { xp } from './Xp';
import { healthGoals } from './widgets/HealthGoals';
import { commits, milestones } from './widgets/Projects';

export interface Home {
  today: IsoDate;
  /** The greeting, shown inside the plan when that comes first. */
  head: React.ReactNode;
  /** The day picked in the sleep and screen time charts. */
  picked: IsoDate;
  pick: (d: IsoDate) => void;
  tasks: Task[];
  projects: Project[];
  habits: Habit[];
  days: HabitsData['days'];
  rest: Set<IsoDate>;
  habitsLoaded: boolean;
  prefs: Preferences;
  xp: XpTotals | null;
  weekPriorities: string[] | null;
  events: CalendarEvent[] | null;
  money: { envelopes: Envelope[]; transactions: Transaction[]; wish: WishItem[] } | null;
  wishAlerts: WishAlert[];
  health: HealthData | null;
  downtime: DowntimeData | null;
  value: (h: Habit, date?: IsoDate) => number;
  complete: (t: Task) => Promise<unknown>;
  toggleHabit: (h: Habit, date?: IsoDate) => Promise<unknown>;
  toggleStep: (h: Habit, index: number) => Promise<unknown>;
  setAmount: (h: Habit, value: number) => Promise<unknown>;
  addMood: (energy: number, pleasant: number) => Promise<unknown>;
  /** Last night: the minute of the day you woke up, and how long you slept. */
  setNight: (wake: number, minutes: number) => Promise<unknown>;
  logWorkout: (kind: Workout['kind']) => Promise<unknown>;
  removeWorkout: (w: Workout) => void;
  setCheckin: (category: WorkoutCheckin, date: IsoDate, done: boolean) => Promise<unknown>;
  loadHealth: () => Promise<unknown>;
  linkWater: (habitId: string | null) => Promise<unknown>;
  createWater: () => Promise<unknown>;
  setBottle: (ml: number) => Promise<unknown>;
  addTask: (text: string, day?: IsoDate) => Promise<boolean>;
  moveEvent: (e: CalendarEvent, start: number, end: number) => Promise<unknown>;
  editEvent: (e: CalendarEvent, patch: EventPatch) => Promise<unknown>;
  editTask: (t: Task, patch: TaskPatch, verb?: string) => Promise<unknown>;
  removeEvent: (e: CalendarEvent) => void;
  removeTask: (t: Task) => void;
  addEvent: (title: string, start: number, end: number) => Promise<unknown>;
  goals: GoalsData | null;
  saveGoal: (area: GoalArea, title: string, target: number | null) => Promise<unknown>;
  removeGoal: (goal: YearGoal) => void;
  /** Shows a short message at the bottom of the page. */
  say: (text: string) => void;
}

export const TOPICS = ['Today', 'Habits', 'Health', 'Sleep', 'Money', 'Goals', 'Downtime', 'Notes and lists'] as const;

/** Lives in the file of the widget it describes. Its name and widths are in WIDGETS (packages/shared/src/home.ts), because the API checks saved layouts with them. */
export interface Widget {
  topic: (typeof TOPICS)[number];
  about: string;
  /** The first one is the default. A style's id is saved in people's layouts, so never change or reuse one. */
  styles: [WidgetStyle, ...WidgetStyle[]];
}
export interface WidgetStyle {
  id: string;
  name: string;
  View: (p: { home: Home }) => React.ReactNode;
  /** When it differs from the widget's own line. */
  about?: string;
}

/** One line per widget; everything else about a widget stays in its own file. */
export const LIBRARY: Record<WidgetId, Widget> = {
  plan,
  habits,
  priorities: todo,
  water,
  mood,
  sleep,
  training,
  goals,
  week,
  xp,
  budget,
  wishList,
  reading,
  calendar,
  countdowns,
  stages,
  rem,
  screen,
  upcoming,
  groceries,
  quickNote,
  healthGoals,
  milestones,
  commits,
};

/** Nothing for a widget this version doesn't know; the default for a style it doesn't know. */
export function viewOf(item: HomeLayout['items'][number]) {
  const id = widgetOf(item.id)?.id as WidgetId;
  if (!LIBRARY[id]) return null;
  const { styles } = LIBRARY[id];
  return (styles.find((s) => s.id === item.style) ?? styles[0]).View;
}
