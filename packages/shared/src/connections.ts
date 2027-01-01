import { z } from 'zod';
import { slotTimes, toMinutes, type ImportedEvent } from './calendar';
import { addDays, daysBetween, type IsoDate } from './dates';
import type { Metric } from './life';
import type { Connection, ConnectionProvider } from './downtime';

// Services you sign in to. LifeOS is self-hosted, so Google and Steam first need an app id or key of your own; GitHub makes its own.
export const SIGN_IN_PROVIDERS = ['google', 'youtube', 'drive', 'googlehealth', 'github', 'steam'] as const;
/** One Google client serves all of these; each has its own sign-in, so they can be different Google accounts. */
export const GOOGLE_PROVIDERS = ['google', 'youtube', 'drive', 'googlehealth'] as const;
export const isGoogle = (p: string): p is (typeof GOOGLE_PROVIDERS)[number] => (GOOGLE_PROVIDERS as readonly string[]).includes(p);
export type SignInProvider = (typeof SIGN_IN_PROVIDERS)[number];
// Public catalog lookup credentials may be used by the hosted administrator's application. Personal-account tokens never belong here.
export const SHARED_CATALOG_PROVIDERS = ['tmdb', 'rawg', 'pixabay', 'pexels'] as const;
export type SharedCatalogProvider = (typeof SHARED_CATALOG_PROVIDERS)[number];
export const isSharedCatalog = (p: string): p is SharedCatalogProvider => (SHARED_CATALOG_PROVIDERS as readonly string[]).includes(p);
export type CatalogAvailability = 'available' | 'unavailable' | 'error';
export interface ConnectionList {
  isOwner: boolean; googleReady: boolean; keySet: boolean; connections: Connection[];
  managedConnections: boolean; disabledProviders: ConnectionProvider[];
  catalogs: Record<SharedCatalogProvider, CatalogAvailability>;
}
/** Where to send the browser. With a `manifest`, it is posted there as a form (GitHub's way of making an app). */
export interface SignInStart { url: string; manifest?: string }
export const GoogleSetup = z.object({
  clientId: z.string().trim().max(300).regex(/^[\w.-]+\.apps\.googleusercontent\.com$/, 'A Google client ID ends in .apps.googleusercontent.com'),
  clientSecret: z.string().trim().regex(/^[\x21-\x7e]{10,300}$/, 'That does not look like a client secret'),
});
export const SteamSetup = z.object({ apiKey: z.string().trim().regex(/^[0-9A-Fa-f]{32}$/, 'A Steam Web API key is 32 letters and digits') });

// ---------- Google Calendar ----------
export const CalendarListReply = z.object({ items: z.array(z.object({
  id: z.string(), summary: z.string().default('Calendar'), selected: z.boolean().default(false), primary: z.boolean().default(false), timeZone: z.string().optional(),
})).default([]) });
const When = z.object({ date: z.iso.date().optional(), dateTime: z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d/).optional() });
export const CalendarEventsReply = z.object({
  nextPageToken: z.string().optional(),
  items: z.array(z.object({
    id: z.string(), status: z.string().optional(), summary: z.string().optional(), start: When.optional(), end: When.optional(),
    attendees: z.array(z.object({ self: z.boolean().optional(), responseStatus: z.string().optional() })).optional(),
  })).default([]),
});

/** Google already repeats recurring events and gives times in the asked-for time zone, so the clock time is read as written. */
export function googleEvents(r: z.infer<typeof CalendarEventsReply>): ImportedEvent[] {
  return r.items.flatMap((e): ImportedEvent[] => {
    if (e.status === 'cancelled' || e.attendees?.some((a) => a.self && a.responseStatus === 'declined')) return [];
    const base = { uid: e.id.slice(0, 300), title: e.summary?.trim().slice(0, 200) || '(No title)' };
    const allDay = (date: IsoDate, last: IsoDate) => [{ ...base, date, endDate: last > date ? last : null, startTime: null, endTime: null }];
    if (e.start?.date) return allDay(e.start.date, e.end?.date ? addDays(e.end.date, -1) : e.start.date); // the end day is not included
    if (!e.start?.dateTime) return [];
    const [date, from] = [e.start.dateTime.slice(0, 10), e.start.dateTime.slice(11, 16)];
    const end = e.end?.dateTime ?? e.start.dateTime;
    const [endDay, to] = [end.slice(0, 10), end.slice(11, 16)];
    const length = daysBetween(date, endDay) * 1440 + toMinutes(to) - toMinutes(from);
    // LifeOS keeps timed events under a day; longer ones cover whole days.
    if (length >= 1440) return allDay(date, to === '00:00' ? addDays(endDay, -1) : endDay);
    const start = toMinutes(from);
    return [{ ...base, ...slotTimes({ date, start, end: start + (length > 0 ? length : 30) }) }];
  });
}

// ---------- YouTube ----------
export interface Playlist { id: string; title: string; count: number | null }
export const PlaylistChoice = z.object({ playlistId: z.string().regex(/^[\w-]{2,64}$/).nullable() });
export const PlaylistsReply = z.object({
  nextPageToken: z.string().optional(),
  items: z.array(z.object({ id: z.string(), snippet: z.object({ title: z.string() }), contentDetails: z.object({ itemCount: z.number() }).optional() })).default([]),
});
export const PlaylistItemsReply = z.object({
  nextPageToken: z.string().optional(),
  items: z.array(z.object({ snippet: z.object({ title: z.string(), resourceId: z.object({ videoId: z.string().optional() }) }) })).default([]),
});
// Removed and private videos stay in a playlist as placeholders with these titles.
export const playlistVideos = (r: z.infer<typeof PlaylistItemsReply>) => r.items.flatMap(({ snippet: s }) => (
  s.resourceId.videoId && s.title !== 'Deleted video' && s.title !== 'Private video' ? [{ videoId: s.resourceId.videoId, title: s.title.slice(0, 200) }] : []));

// ---------- Google Health ----------
// Google sends whole numbers as text.
const Civil = z.object({ date: z.object({ year: z.number().int(), month: z.number().int(), day: z.number().int() }) });
const isoDay = ({ year, month, day }: z.infer<typeof Civil>['date']): IsoDate => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
export const HealthStepsReply = z.object({
  rollupDataPoints: z.array(z.object({ civilStartTime: Civil, steps: z.object({ countSum: z.coerce.number() }).optional() })).default([]),
});
export const HealthPointsReply = z.object({
  nextPageToken: z.string().optional(),
  dataPoints: z.array(z.object({
    sleep: z.object({
      interval: z.object({ startTime: z.string(), endTime: z.string(), endUtcOffset: z.string().optional(), civilEndTime: Civil.optional() }),
      summary: z.object({ minutesAsleep: z.coerce.number().optional() }).optional(),
      metadata: z.object({ nap: z.boolean().optional() }).optional(),
    }).optional(),
    dailyRestingHeartRate: z.object({ date: Civil.shape.date, beatsPerMinute: z.coerce.number() }).optional(),
  })).default([]),
});

// Google's own examples leave the local day out and give the offset instead, such as "-18000s".
const wakeDay = (i: { endTime: string; endUtcOffset?: string; civilEndTime?: z.infer<typeof Civil> }): IsoDate => (i.civilEndTime
  ? isoDay(i.civilEndTime.date)
  : new Date(Date.parse(i.endTime) + (parseInt(i.endUtcOffset ?? '0', 10) || 0) * 1000).toISOString().slice(0, 10));

/** One number per day and kind. A night counts for the day you woke up; its parts are added up and naps are left out. */
export function healthMetrics(steps: z.infer<typeof HealthStepsReply>, points: z.infer<typeof HealthPointsReply>['dataPoints']): Metric[] {
  const nights = new Map<IsoDate, number>();
  for (const { sleep: s } of points) {
    if (!s || s.metadata?.nap) continue;
    const date = wakeDay(s.interval);
    const minutes = s.summary?.minutesAsleep ?? (Date.parse(s.interval.endTime) - Date.parse(s.interval.startTime)) / 60_000;
    nights.set(date, (nights.get(date) ?? 0) + Math.round(minutes));
  }
  const heart = new Map(points.flatMap(({ dailyRestingHeartRate: h }) => (h ? [[isoDay(h.date), h.beatsPerMinute] as const] : [])));
  return [
    ...steps.rollupDataPoints.flatMap((p) => (p.steps ? [{ date: isoDay(p.civilStartTime.date), kind: 'steps' as const, value: p.steps.countSum }] : [])),
    ...[...nights].map(([date, value]) => ({ date, kind: 'sleep_minutes' as const, value })),
    ...[...heart].map(([date, value]) => ({ date, kind: 'resting_hr' as const, value })),
  ];
}

// ---------- Steam ----------
export interface SteamGame { appId: number; name: string; minutes: number; recentMinutes: number }
export const SteamGamesReply = z.object({ response: z.object({
  games: z.array(z.object({ appid: z.number().int(), name: z.string().optional(), playtime_forever: z.number().default(0), playtime_2weeks: z.number().default(0) })).optional(),
}) });
/** The games on the go: played in the last two weeks, most played first. Null when Steam hides the library. */
export const steamRecent = (r: z.infer<typeof SteamGamesReply>): SteamGame[] | null => r.response.games
  ?.filter((g) => g.playtime_2weeks > 0).sort((a, b) => b.playtime_2weeks - a.playtime_2weeks).slice(0, 30)
  .map((g) => ({ appId: g.appid, name: g.name ?? `Steam game ${g.appid}`, minutes: g.playtime_forever, recentMinutes: g.playtime_2weeks })) ?? null;

// ---------- Deku Deals ----------
// No official API: adding ".json" to a list's public share link gives the list. The fields are the ones another project's README documents,
// not checked against a real list, so only the name is required.
export const DekuConnect = z.object({
  url: z.string().trim().max(300).regex(/^https:\/\/(www\.)?dekudeals\.com\/(wishlist|collection)\/[\w-]+(\.json)?\/?([?#].*)?$/, 'Paste the share link of your wishlist or collection, such as https://www.dekudeals.com/wishlist/…')
    .transform((u) => `https://www.dekudeals.com${new URL(u).pathname.replace(/\/$/, '').replace(/\.json$/, '')}`),
});
export interface DekuGame { name: string; link: string | null; platform: string | null; format: string | null }
const DekuItem = z.object({ name: z.string().min(1), link: z.string().nullish(), platform: z.string().nullish(), format: z.string().nullish() });
export const DekuReply = z.union([z.object({ items: z.array(DekuItem) }).transform((r) => r.items), z.array(DekuItem)]);
export const dekuGames = (items: z.infer<typeof DekuReply>): DekuGame[] => items.map((g) => ({
  name: g.name.slice(0, 200), link: g.link?.startsWith('https://www.dekudeals.com/') ? g.link : null, platform: g.platform || null, format: g.format || null,
}));

// ---------- Coursera ----------
// Its Calendar Sync gives every learner a private link to their deadlines. There is no other official way in for a learner.
export const CourseraConnect = z.object({
  url: z.string().trim().max(300).regex(/^(https?|webcal):\/\/(www\.)?coursera\.org\/api\/rest\/v1\/learnercalendars\/\d+\/[\w-]+$/, 'Paste the link from Coursera → Settings → Calendar Sync → Other calendar')
    .transform((u) => `https://www.coursera.org${u.slice(u.indexOf('/api/'))}`),
  timeZone: z.string().max(60).refine((timeZone) => { try { new Intl.DateTimeFormat('en', { timeZone }); return true; } catch { return false; } }, 'Unknown time zone'),
});
export interface CourseraDeadline { uid: string; title: string; url: string | null; date: IsoDate; time: string }

/** The calendar's entries, or null when it isn't one. Each lists what is due that week in its description; its end is the deadline. */
export function courseraDeadlines(ics: string, timeZone: string): CourseraDeadline[] | null {
  if (!ics.startsWith('BEGIN:VCALENDAR')) return null;
  const clock = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short', timeStyle: 'short' }); // "2026-12-28 23:59"
  return ics.replace(/\r?\n[ \t]/g, '').split('BEGIN:VEVENT').slice(1).flatMap((event) => {
    const field = (name: string) => event.match(new RegExp(`^${name}:(.*)$`, 'm'))?.[1]?.trim().replace(/\\n/g, '\n').replace(/\\([,;\\])/g, '$1');
    const [uid, end] = [field('UID'), field('DTEND')?.match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/)];
    if (!uid || !end) return [];
    const course = (field('SUMMARY') ?? 'Coursera').replace(/^Assignment Due -- /, '');
    const about = field('DESCRIPTION') ?? '';
    const items = [...about.matchAll(/^ - (.+)$/gm)].map((m) => m[1]!.trim()).join(', ');
    const [date, time] = clock.format(Date.UTC(+end[1]!, +end[2]! - 1, +end[3]!, +end[4]!, +end[5]!, +end[6]!)).split(' ') as [IsoDate, string];
    return [{ uid, title: (items ? `${items} · ${course}` : course).slice(0, 300), url: about.match(/https:\/\/www\.coursera\.org\/\S+/)?.[0] ?? null, date, time }];
  });
}
