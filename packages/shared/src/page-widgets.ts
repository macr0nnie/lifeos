// The parts each page is made of, in the order and the widths it starts with. Widths are twelfths of a row.
// `under` puts a part below the one before it, in the same column. An `optional` one waits in the library.
// On a tablet a width of 5 or more fills the row, so `tabletSpan: 4` keeps two parts beside each other there.
// An id is saved in people's layouts, so never change or reuse one.
interface Part { id: string; title: string; minSpan: number; maxSpan: number; defaultSpan: number; under?: boolean; optional?: boolean; tabletSpan?: number; lastOnPhone?: boolean }
const part = <const I extends string>(id: I, title: string, defaultSpan: number, minSpan: number, more?: Pick<Part, 'under' | 'optional' | 'tabletSpan' | 'lastOnPhone'>) => ({ id, title, defaultSpan, minSpan, maxSpan: 12, ...more });
const UNDER = { under: true }, HALF = { tabletSpan: 4 };

export const PAGE_WIDGETS = {
  tasksDay: [
    part('hours', 'Hours', 3, 3, { lastOnPhone: true }),
    part('list', 'To do', 5, 4, HALF),
    part('routines', 'Routines', 4, 3, { tabletSpan: 12 }),
    part('undated', 'No date yet', 4, 3, UNDER),
  ],
  tasksWeek: [part('view', 'Week', 12, 9)],
  tasksBoard: [part('view', 'Board', 12, 8)],
  tasksRoutines: [part('view', 'Routines', 12, 8)],
  tasksList: [part('view', 'Tasks', 12, 5)],
  habits: [
    part('today', 'Today', 12, 5),
    part('tracker', 'Tracker', 12, 7),
    part('week', 'This week', 12, 5),
    part('archived', 'Archived habits', 12, 4),
  ],
  calendar: [
    part('unplanned', 'Not planned yet', 12, 4),
    part('calendar', 'Calendar', 12, 8),
  ],
  reset: [
    part('back', 'Look back', 12, 7),
    part('compare', 'Against the week before', 12, 4),
    part('head', 'Clear your head', 8, 5),
    part('chores', 'Chores', 4, 3),
    part('plan', 'Plan the week', 5, 4),
    part('glance', 'Week at a glance', 7, 5),
  ],
  tables: [part('tables', 'Tables', 12, 4)],
  content: [
    part('add', 'New idea', 12, 4),
    part('weeks', 'Next four weeks', 12, 6),
    part('pipeline', 'Pipeline', 12, 6),
    part('recent', 'Last 30 days', 12, 4),
  ],
  boards: [part('boards', 'Boards', 12, 4)],
  notes: [part('notes', 'Notes', 12, 8)],
  learning: [
    part('add', 'Add to library', 12, 4),
    part('now', 'Working on now', 7, 4),
    part('week', 'This week', 5, 4),
    part('library', 'Library', 12, 5),
    part('topics', 'Topics to learn', 12, 6),
  ],
  money: [
    part('add', 'Add an amount', 12, 6),
    part('numbers', 'Totals', 12, 4),
    part('pace', 'Pace', 7, 4),
    part('spending', 'Where it went', 5, 4),
    part('changes', 'What changed', 12, 5),
    part('sort', 'Where does this go?', 12, 5),
    part('transactions', 'Transactions', 7, 5),
    part('envelopes', 'Budget', 5, 4),
    part('subscriptions', 'Subscriptions', 5, 4, UNDER),
    part('goals', 'Savings goals', 7, 4),
    part('year', 'Year', 5, 4),
    part('wishes', 'Wish list', 12, 5),
    part('tools', 'Import, word rules and sale events', 12, 6),
  ],
  projects: [
    part('attention', 'Needs attention', 6, 4, HALF),
    part('calendar', 'Calendar', 6, 4, HALF),
    part('timeline', 'Timeline', 12, 6),
    part('cards', 'Your projects', 12, 4),
    part('away', 'On the shelf and archived', 12, 4),
  ],
  health: [
    part('goals', 'Goals today', 12, 4),
    part('sleep', 'Sleep and recovery', 6, 5),
    part('movement', 'Movement and workouts', 6, 5, UNDER),
    part('checkins', 'Workout check-ins', 6, 4, UNDER),
    part('habits', 'Health habits', 6, 3, UNDER),
    part('screen', 'Digital balance', 6, 4),
    part('mood', 'Mood and energy', 6, 5, UNDER),
    part('water', 'Water', 6, 3, UNDER),
    part('measurements', 'Manual measurements', 12, 4),
    part('signals', 'Other signals', 12, 4),
    part('google', 'Google Health', 12, 4),
    part('patterns', 'Patterns', 12, 4),
  ],
  healthPlain: [
    part('numbers', 'Your numbers', 12, 4),
    part('watch', 'From your watch', 12, 5),
    part('screen', 'Screen time', 12, 5),
    part('google', 'Google Health', 12, 4),
    part('training', 'Training', 7, 5),
    part('water', 'Water', 5, 3),
    part('habits', 'Health habits', 5, 3, UNDER),
    part('plans', 'Gym plans', 12, 5),
    part('feel', 'How do you feel right now?', 6, 5),
    part('hours', 'Best hours and days', 6, 5),
    part('patterns', 'Patterns', 12, 4),
  ],
  // A project's Home.
  project: [
    part('tasks', 'Tasks', 8, 5),
    part('features', 'GitHub features', 8, 5, UNDER),
    part('tables', 'Tables', 8, 5, UNDER),
    part('notes', 'Notes', 8, 5, UNDER),
    part('calendar', 'Calendar', 4, 3),
    part('milestones', 'Milestones', 4, 3, UNDER),
    part('files', 'Links and files', 4, 3, UNDER),
  ],
  meals: [
    part('groceries', 'Grocery list', 6, 3, HALF),
    part('add', 'Add a recipe', 6, 4, HALF),
    part('cookbook', 'Your cookbook', 12, 5),
  ],
  downtime: [
    part('now', 'On the go', 12, 4),
    part('anime', 'Anime', 12, 4),
    part('manga', 'Manga', 12, 4),
    part('show', 'Shows', 12, 4),
    part('film', 'Films', 12, 4),
    part('book', 'Books', 12, 4),
    part('game', 'Games', 12, 4),
    part('bookorbit', 'Reading in BookOrbit', 12, 4),
    part('steam', 'Playing on Steam', 12, 4),
    part('dekudeals', 'Games from Deku Deals', 12, 4),
  ],
} satisfies Record<string, Part[]>;

export type WidgetPage = keyof typeof PAGE_WIDGETS;
export type PartId<P extends WidgetPage> = (typeof PAGE_WIDGETS)[P][number]['id'];
