import { z } from 'zod';

/** What a new person can pick from. Home and Connections are always there. */
export const PAGE_IDS = ['tasks', 'habits', 'calendar', 'reset', 'projects', 'tables', 'content', 'boards', 'notes', 'learning', 'money', 'health', 'meals', 'downtime'] as const;
export type PageId = (typeof PAGE_IDS)[number];
export const STARTER_PAGES: PageId[] = ['tasks', 'habits', 'calendar'];

const Currency = z.string().regex(/^[A-Z]{3}$/).refine((currency) => { try { new Intl.NumberFormat('en', { style: 'currency', currency }); return true; } catch { return false; } }, 'Unknown currency');

/** What you aim for on Health: minutes, steps, and for screen time the most you want. Workout days are `gymDays`. */
export const HealthGoals = z.object({
  sleep: z.number().int().min(60).max(1440),
  steps: z.number().int().min(100).max(100_000),
  screen: z.number().int().min(15).max(1440),
  exercise: z.number().int().min(5).max(720),
});
export type HealthGoals = z.infer<typeof HealthGoals>;
const GOALS: HealthGoals = { sleep: 480, steps: 8000, screen: 150, exercise: 45 };

/** The looks a page can have. The first one shows until someone picks another. */
export const LOOKS = { habits: ['tiles', 'list', 'week', 'cards'] } as const;
export type HabitsLook = (typeof LOOKS.habits)[number];

export const AppSettings = z.object({
  welcome: z.boolean(), // still to go through the welcome steps
  pages: z.array(z.enum(PAGE_IDS)).max(PAGE_IDS.length).nullable(), // null shows every page
  currency: Currency,
  plain: z.boolean(), // everyday names and short guides, for people who didn't set LifeOS up themselves
  gymDays: z.number().int().min(0).max(7), // a week; 0 keeps the gym out of Tasks
  goals: HealthGoals,
  looks: z.object({ habits: z.enum(LOOKS.habits) }).partial(),
});
export type AppSettings = z.infer<typeof AppSettings>;

/** The welcome can only be finished: while it is open, a first recovery key needs no password. */
export const AppSettingsPatch = AppSettings.omit({ plain: true }).extend({ welcome: z.literal(false) }).partial();

/** Accounts from before people could choose keep everything they had. */
export const APP_DEFAULTS: AppSettings = { welcome: false, pages: null, currency: 'USD', plain: false, gymDays: 4, goals: GOALS, looks: {} };
export const NEW_ACCOUNT: AppSettings = { welcome: true, pages: STARTER_PAGES, currency: 'USD', plain: true, gymDays: 0, goals: GOALS, looks: {} };

/** A saved look that no longer exists shows the first one. */
export const habitsLook = (app: Pick<AppSettings, 'looks'>): HabitsLook => LOOKS.habits.find((l) => l === app.looks.habits) ?? LOOKS.habits[0];

export const showsPage = (app: Pick<AppSettings, 'pages'>, id: string) => !app.pages || (app.pages as string[]).includes(id);

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'INR', 'JPY', 'KRW', 'CNY', 'SGD', 'HKD', 'PHP', 'ZAR', 'NGN', 'BRL', 'MXN', 'AED'];
const EURO = 'AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK'.split(' ');
const OF_REGION: Record<string, string> = {
  US: 'USD', GB: 'GBP', CA: 'CAD', AU: 'AUD', NZ: 'NZD', CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK', IN: 'INR', JP: 'JPY', KR: 'KRW',
  CN: 'CNY', SG: 'SGD', HK: 'HKD', PH: 'PHP', ZA: 'ZAR', NG: 'NGN', BR: 'BRL', MX: 'MXN', AE: 'AED',
};
/** A first guess from the browser's language, such as en-GB; people can change it. */
export function currencyFor(locale: string): string {
  const region = locale.split('-').find((part) => /^[A-Z]{2}$/.test(part)) ?? '';
  return EURO.includes(region) ? 'EUR' : OF_REGION[region] ?? 'USD';
}
