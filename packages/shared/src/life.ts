import { z } from 'zod';
import { Id } from './ids';
import { addDays, weekday, weekOf, type IsoDate } from './dates';

// ---------- Content ----------
export const CONTENT_STAGES = ['idea', 'making', 'ready', 'published'] as const;
export const CONTENT_KINDS = ['video', 'short', 'stream'] as const;
export const CHECKLIST = ['Script', 'Record', 'Edit', 'Thumbnail', 'Title', 'Description', 'Scheduled'] as const;
export type ContentStage = (typeof CONTENT_STAGES)[number];
export type ContentKind = (typeof CONTENT_KINDS)[number];
export interface ContentStats { views?: number; likes?: number; comments?: number; subscribers?: number }
export interface ContentPiece { id: string; title: string; kind: ContentKind; stage: ContentStage; dueDate: IsoDate | null; checklist: boolean[]; stats: ContentStats | null; publishedOn: IsoDate | null }

const Count = z.number().int().min(0).max(1_000_000_000);
export const ContentCreate = z.object({ id: Id, title: z.string().trim().min(1).max(200), kind: z.enum(CONTENT_KINDS).default('video'), dueDate: z.iso.date().nullable().default(null) });
export const ContentPatch = z.object({
  title: z.string().trim().min(1).max(200), kind: z.enum(CONTENT_KINDS), stage: z.enum(CONTENT_STAGES), dueDate: z.iso.date().nullable(),
  checklist: z.array(z.boolean()).max(CHECKLIST.length), stats: z.object({ views: Count, likes: Count, comments: Count, subscribers: z.number().int().min(-1_000_000).max(1_000_000) }).partial().nullable(),
  publishedOn: z.iso.date().nullable(),
}).partial();

// The type is a tag anywhere or the last word: "Jump bug in 30 seconds short" → a short; "Devlog #stream Q&A" → a stream.
export function parseIdea(text: string): { title: string; kind: ContentKind } {
  const m = text.match(/(?:^|\s)#(short|stream|video)(?=\s|$)/i) ?? text.match(/(?<=\S)\s+(short|stream|video)\s*$/i);
  const kind = (m?.[1]?.toLowerCase() ?? 'video') as ContentKind;
  const title = (m ? text.replace(m[0], ' ') : text).trim().replace(/\s+/g, ' ');
  return { title: title || text.trim(), kind };
}

// The next four weeks (Monday first) with what is due, flagging weeks without a video or short.
export function contentWeeks<P extends Pick<ContentPiece, 'kind' | 'dueDate'>>(pieces: P[], today: IsoDate) {
  const monday = addDays(today, -weekday(today));
  return Array.from({ length: 4 }, (_, i) => {
    const start = addDays(monday, i * 7);
    const end = addDays(start, 6);
    const items = pieces.filter((p) => p.dueDate && p.dueDate >= start && p.dueDate <= end).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
    return { start, items, gap: !items.some((p) => p.kind !== 'stream') };
  });
}

// ---------- Learning ----------
export const LEARNING_KINDS = ['course', 'video', 'book'] as const;
export type LearningKind = (typeof LEARNING_KINDS)[number];
export interface LearningItem { id: string; title: string; kind: LearningKind; provider: string | null; url: string | null; topic: string | null; status: 'saved' | 'active' | 'done' }
export interface LearningTopic { id: string; name: string; column: 'now' | 'next' | 'later' | 'done' }
export const LearningCreate = z.object({
  id: Id, title: z.string().trim().min(1).max(200), kind: z.enum(LEARNING_KINDS), provider: z.string().trim().max(60).nullable().default(null),
  url: z.url({ protocol: /^https?$/ }).max(2000).nullable().default(null), topic: z.string().trim().max(60).nullable().default(null),
});
export const LearningPatch = z.object({ title: z.string().trim().min(1).max(200), topic: z.string().trim().max(60).nullable(), status: z.enum(['saved', 'active', 'done']) }).partial();
export const StudyDay = z.object({ date: z.iso.date(), worked: z.boolean() });
export const TopicCreate = z.object({ id: Id, name: z.string().trim().min(1).max(80), column: z.enum(['now', 'next', 'later', 'done']).default('next') });
export const TopicPatch = z.object({ name: z.string().trim().min(1).max(80), column: z.enum(['now', 'next', 'later', 'done']) }).partial();
export const LearningPrefs = z.object({ targetRole: z.string().trim().max(120).nullable(), studyDaysGoal: z.number().int().min(1).max(7) }).partial();

// What a pasted link or title most likely is: YouTube is a video, Coursera/Udemy/edX a course, no link a book.
export function learningKind(text: string): { kind: LearningKind; provider: string | null; url: string | null } {
  const t = text.trim();
  if (!/^https?:\/\//.test(t)) return { kind: 'book', provider: null, url: null };
  let host = '';
  try { host = new URL(t).hostname.replace(/^www\./, ''); } catch { return { kind: 'book', provider: null, url: null }; }
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(host)) return { kind: 'video', provider: 'YouTube', url: t };
  const courses: Record<string, string> = { 'coursera.org': 'Coursera', 'udemy.com': 'Udemy', 'edx.org': 'edX', 'khanacademy.org': 'Khan Academy', 'freecodecamp.org': 'freeCodeCamp' };
  const hit = Object.keys(courses).find((h) => host === h || host.endsWith(`.${h}`));
  return hit ? { kind: 'course', provider: courses[hit]!, url: t } : { kind: 'course', provider: host, url: t };
}

// Consecutive days worked, counting back from today (or yesterday if today isn't marked yet).
export function studyStreak(days: Set<IsoDate>, today: IsoDate) {
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(d)) { n++; d = addDays(d, -1); }
  return n;
}

// ---------- Health ----------
export const WORKOUT_KINDS = ['gym', 'yoga', 'pilates', 'meditation', 'other'] as const;
// One tap a day on Health: the gym, or Pilates or yoga.
export const WORKOUT_CHECKINS = ['gym', 'pilates_yoga'] as const;
export type WorkoutCheckin = (typeof WORKOUT_CHECKINS)[number];
export const workoutCheckinLabel = (category: WorkoutCheckin) => (category === 'gym' ? 'Gym' : 'Pilates or yoga');
export const isWorkoutCheckin = (w: Pick<Workout, 'kind'>, category: WorkoutCheckin) => (category === 'gym' ? w.kind === 'gym' : w.kind === 'pilates' || w.kind === 'yoga');
/** What the day's one choice shows. A day with details (a body part, a note, two sessions) is locked, so a tap never throws them away. */
export function dayCheckins(workouts: Workout[], date: IsoDate) {
  const rows = workouts.filter((w) => w.date === date && WORKOUT_CHECKINS.some((c) => isWorkoutCheckin(w, c)));
  const locked = rows.length > 1 || rows.some((w) => w.focus !== null || w.note !== null);
  return { rows, locked, choices: WORKOUT_CHECKINS.map((category) => ({ category, done: rows.some((w) => isWorkoutCheckin(w, category)) })) };
}
export const GYM_FOCUS = ['Legs', 'Back', 'Arms', 'Full body'] as const;
export const METRICS = ['sleep_minutes', 'steps', 'resting_hr', 'screen_minutes', 'sleep_deep_minutes', 'sleep_light_minutes', 'sleep_rem_minutes', 'sleep_awake_minutes', 'bedtime_minutes', 'wake_minutes', 'hrv_ms', 'respiratory_rate', 'spo2_percent', 'skin_temp_delta_centi', 'exercise_minutes', 'distance_meters', 'workout_count'] as const;
export const MOOD_TAGS = ['motivated', 'focused', 'calm', 'tired', 'anxious', 'stressed', 'social', 'sore'] as const;
export type MetricKind = (typeof METRICS)[number];
export interface Workout { id: string; date: IsoDate; kind: (typeof WORKOUT_KINDS)[number]; focus: string | null; note: string | null }
export interface MoodCheckin { id: string; at: string; date: IsoDate; hour: number; energy: number; pleasant: number; tags: string[] }
export interface Metric { date: IsoDate; kind: MetricKind; value: number; source?: 'typed' | 'phone' | 'google' }
/** The newest number in the days given, and the usual one. Today is still going, so it counts towards the usual only when there is nothing else. */
export function metricSummary(metrics: Metric[], kind: MetricKind, today: IsoDate, days = 14) {
  const mine = metrics.filter((m) => m.kind === kind && m.date <= today && m.date > addDays(today, -days)).sort((a, b) => a.date.localeCompare(b.date));
  const finished = mine.filter((m) => m.date < today);
  const counted = finished.length ? finished : mine;
  return { latest: mine.at(-1) ?? null, usual: counted.length ? Math.round(counted.reduce((sum, m) => sum + m.value, 0) / counted.length) : null };
}
export const WorkoutCreate = z.object({ id: Id, date: z.iso.date(), kind: z.enum(WORKOUT_KINDS), focus: z.string().trim().max(40).nullable().default(null), note: z.string().trim().max(500).nullable().default(null) });
export const WorkoutPatch = z.object({ note: z.string().trim().max(500).nullable().transform((n) => n || null) });

// Everything one tap can log. Gym sessions carry a focus, the rest are their own kind.
export const TRAININGS = ['Legs', 'Back', 'Arms', 'Full body', 'Yoga', 'Pilates', 'Meditation'] as const;
export type Training = (typeof TRAININGS)[number];
// For people without a gym goal, who don't split sessions by body part.
export const EVERYDAY_TRAININGS = ['Walk', 'Run', 'Cycling', 'Swimming', 'Gym', 'Yoga', 'Stretching', 'Other'] as const;
export type AnyTraining = Training | (typeof EVERYDAY_TRAININGS)[number];
export const trainingLabel = (w: Pick<Workout, 'kind' | 'focus'>) => w.focus ?? w.kind[0]!.toUpperCase() + w.kind.slice(1);
export const trainingWorkout = (t: AnyTraining | null): Pick<Workout, 'kind' | 'focus'> =>
{
  if (t === null) return { kind: 'gym', focus: null };
  if ((GYM_FOCUS as readonly string[]).includes(t)) return { kind: 'gym', focus: t };
  const kind = WORKOUT_KINDS.find((k) => k === t.toLowerCase());
  return kind ? { kind, focus: null } : { kind: 'other', focus: t };
};

/** The last day of each kind of training, up to today. */
export function lastTrained(workouts: Workout[], today: IsoDate) {
  const last = new Map<string, IsoDate>();
  for (const w of workouts) if (w.date <= today && w.date > (last.get(trainingLabel(w)) ?? '')) last.set(trainingLabel(w), w.date);
  return last;
}
export const focusByAge = (last: Map<string, IsoDate>) => [...GYM_FOCUS].sort((a, b) => (last.get(a) ?? '').localeCompare(last.get(b) ?? ''));

// shortcut: one goal for everyone, the owner's; make it a preference when someone wants another number.
/** Days you went to the gym this week, Monday first. Two sessions on one day count once. */
export const gymDays = (workouts: Workout[], today: IsoDate) => new Set(workouts.filter((w) => w.kind === 'gym' && weekOf(today).includes(w.date)).map((w) => w.date));

// The goals on Home's Training widget, and what one tap logs for each.
// shortcut: weekly goals are fixed here; make them preferences when someone wants other numbers.
export const TRAINING_GOALS = [
  { name: 'Gym', color: 'peach', goal: 4, kinds: ['gym'], log: ['Gym'] },
  { name: 'Yoga or meditate', color: 'mauve', goal: 5, kinds: ['yoga', 'pilates', 'meditation'], log: ['Yoga', 'Meditate'] },
] as const satisfies { name: string; color: string; goal: number; kinds: Workout['kind'][]; log: readonly string[] }[];
export const QUICK_LOG = { Gym: 'gym', Yoga: 'yoga', Meditate: 'meditation' } as const satisfies Record<(typeof TRAINING_GOALS)[number]['log'][number], Workout['kind']>;
/** Days trained in each of the last four weeks, this week last. Two sessions on one day count once. */
export function fourWeeks(workouts: Workout[], kinds: readonly Workout['kind'][], today: IsoDate) {
  const mine = workouts.filter((w) => kinds.includes(w.kind));
  return [21, 14, 7, 0].map((ago) => { const week = weekOf(addDays(today, -ago)); return new Set(mine.filter((w) => week.includes(w.date)).map((w) => w.date)).size; });
}

// A night on a line from 20:00 to 12:00, in minutes from 20:00.
export const NIGHT_MINUTES = 16 * 60;
export const nightMinute = (minuteOfDay: number) => (minuteOfDay + 4 * 60) % (24 * 60);
export const minuteOfDay = (nightMin: number) => (((nightMin + 20 * 60) % (24 * 60)) + 24 * 60) % (24 * 60);
export interface Night { date: IsoDate; bed: number; wake: number; minutes: number; guess: boolean }
/** The night you woke up from on `date`. Without a saved wake time it is drawn as if you woke at 7, and marked as a guess. */
export function nightOf(metrics: Metric[], date: IsoDate): Night | null {
  const at = (kind: MetricKind) => metrics.find((m) => m.kind === kind && m.date === date)?.value;
  const minutes = at('sleep_minutes');
  if (!minutes) return null;
  const saved = at('wake_minutes');
  const wake = nightMinute(saved ?? 7 * 60);
  return { date, bed: wake - minutes, wake, minutes, guess: saved === undefined };
}

export interface GymPlan { id: string; title: string; focus: Training | null; youtubeId: string | null; fileId: string | null }
export const GymVideoCreate = z.object({ id: Id, url: z.string().trim().max(500) });
export const GymPlanPatch = z.object({ title: z.string().trim().min(1).max(120), focus: z.enum(TRAININGS).nullable() }).partial();

// The video id in a YouTube link (watch, youtu.be, Shorts, live or embed); null for anything else.
export function youtubeId(text: string): string | null {
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`); } catch { return null; }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  const path = url.pathname.split('/').filter(Boolean);
  const id = host === 'youtu.be' ? path[0] : host !== 'youtube.com' ? null : path[0] === 'watch' ? url.searchParams.get('v') : ['shorts', 'live', 'embed'].includes(path[0] ?? '') ? path[1] : null;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}
export const MoodCreate = z.object({
  id: Id, at: z.iso.datetime({ offset: true }), date: z.iso.date(), hour: z.number().int().min(0).max(23),
  energy: z.number().int().min(1).max(5), pleasant: z.number().int().min(1).max(5), tags: z.array(z.string().trim().min(1).max(30)).max(10).default([]),
});
const METRIC_MAX: Record<MetricKind, number> = { sleep_minutes: 24 * 60, steps: 200_000, resting_hr: 250, screen_minutes: 24 * 60, sleep_deep_minutes: 1440, sleep_light_minutes: 1440, sleep_rem_minutes: 1440, sleep_awake_minutes: 1440, bedtime_minutes: 1439, wake_minutes: 1439, hrv_ms: 1000, respiratory_rate: 100, spo2_percent: 100, skin_temp_delta_centi: 3000, exercise_minutes: 1440, distance_meters: 200000, workout_count: 100 };
export const MetricSet = z.object({ value: z.number().int().min(-3000).max(200_000).nullable() });
export const metricMin = (k: MetricKind) => k === 'skin_temp_delta_centi' ? -3000 : (['hrv_ms','respiratory_rate','spo2_percent'].includes(k) ? 1 : 0);
export const metricMax = (k: MetricKind) => METRIC_MAX[k];

// "7.5", "7:20", "7h 20m", "7h" → minutes.
export function parseDuration(text: string): number | null {
  const t = text.trim().toLowerCase();
  let m = t.match(/^(\d{1,2}):([0-5]\d)$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = t.match(/^(\d{1,2})\s*h(?:\s*(\d{1,2})\s*m?)?$/);
  if (m) return Number(m[1]) * 60 + Number(m[2] ?? 0);
  m = t.match(/^(\d{1,2}(?:\.\d+)?)$/);
  if (m) return Math.round(Number(m[1]) * 60);
  m = t.match(/^(\d{1,3})\s*m(?:in)?$/);
  return m ? Number(m[1]) : null;
}
export const formatDuration = (min: number) => `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, '0')}m`;

// Average energy by weekday and 3-hour block; a slot needs at least 2 check-ins.
export function bestHours(checkins: Pick<MoodCheckin, 'date' | 'hour' | 'energy'>[]) {
  const sums = new Map<string, { n: number; total: number }>();
  for (const c of checkins) {
    const key = `${weekday(c.date)}:${Math.floor(c.hour / 3)}`;
    const s = sums.get(key) ?? { n: 0, total: 0 };
    sums.set(key, { n: s.n + 1, total: s.total + c.energy });
  }
  const grid = Array.from({ length: 7 }, (_, d) => Array.from({ length: 8 }, (_, b) => { const s = sums.get(`${d}:${b}`); return s && s.n >= 2 ? s.total / s.n : null; }));
  let best: { day: number; block: number; avg: number } | null = null;
  grid.forEach((row, day) => row.forEach((avg, block) => { if (avg != null && (!best || avg > best.avg)) best = { day, block, avg }; }));
  return { grid, best: best as { day: number; block: number; avg: number } | null };
}

// Plain counts from your own entries; each needs at least 5 matching days on both sides.
export function moodPatterns(checkins: Pick<MoodCheckin, 'date' | 'energy' | 'tags'>[], sleep: Map<IsoDate, number>) {
  const byDay = new Map<IsoDate, { energy: number[]; anxious: boolean }>();
  for (const c of checkins) {
    const d = byDay.get(c.date) ?? { energy: [], anxious: false };
    d.energy.push(c.energy);
    d.anxious ||= c.tags.includes('anxious');
    byDay.set(c.date, d);
  }
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const out: { title: string; detail: string }[] = [];
  const short: number[] = [];
  const rested: number[] = [];
  let anxiousAfterShort = 0;
  let anxiousDays = 0;
  for (const [date, d] of byDay) {
    const slept = sleep.get(date);
    if (d.anxious) anxiousDays++;
    if (slept == null) continue;
    if (slept < 6 * 60) { short.push(avg(d.energy)); if (d.anxious) anxiousAfterShort++; } else if (slept >= 7 * 60) rested.push(avg(d.energy));
  }
  if (short.length >= 5 && rested.length >= 5) {
    out.push({ title: 'Sleep and energy', detail: `Average energy ${avg(rested).toFixed(1)} on ${rested.length} days after 7 h or more of sleep, ${avg(short).toFixed(1)} on ${short.length} days after under 6 h.` });
  }
  if (anxiousDays >= 5) out.push({ title: 'Anxious days', detail: `${anxiousAfterShort} of ${anxiousDays} anxious days came after under 6 h of sleep.` });
  return out;
}

// ---------- Meals ----------
export interface Recipe { id: string; name: string; url: string | null; mine: boolean; status: 'to_try' | 'tried'; rating: number | null; favourite: boolean; ingredients: string[]; steps: string[]; note: string | null }
const Lines = z.array(z.string().trim().min(1).max(500)).max(100);
export const RecipeCreate = z.object({
  id: Id, name: z.string().trim().min(1).max(200), url: z.url({ protocol: /^https?$/ }).max(2000).nullable().default(null), mine: z.boolean().default(false),
  ingredients: Lines.default([]), steps: Lines.default([]), note: z.string().max(2000).nullable().default(null),
});
export const RecipePatch = z.object({ name: z.string().trim().min(1).max(200), url: z.url({ protocol: /^https?$/ }).max(2000).nullable(), status: z.enum(['to_try', 'tried']), rating: z.number().int().min(1).max(5).nullable(), favourite: z.boolean(), ingredients: Lines, steps: Lines, note: z.string().max(2000).nullable() }).partial();

export interface GroceryItem { id: string; name: string; done: boolean }
export const GroceryAdd = z.object({ items: z.array(z.object({ id: Id, name: z.string().trim().min(1).max(500) })).min(1).max(100) });
export const GroceryPatch = z.object({ done: z.boolean() });
export const GroceryRemove = z.object({ ids: z.array(Id).min(1).max(500) });

// A readable name from a recipe link: the last path part, dashes to spaces ("…/creamy-tomato-pasta/" → "Creamy tomato pasta").
export function recipeFromUrl(url: string): { name: string; source: string } | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const part = u.pathname.split('/').filter(Boolean).filter((p) => !/^\d+$/.test(p) && !/^(recipes?|r)$/i.test(p)).pop();
  const words = part ? decodeURIComponent(part).replace(/\.(html?|php)$/i, '').replace(/[-_]+/g, ' ').trim() : '';
  return { name: words ? words[0]!.toUpperCase() + words.slice(1) : u.hostname, source: u.hostname.replace(/^www\./, '') };
}
export const splitList = (text: string, sep: RegExp = /\n|,/) => text.split(sep).map((x) => x.trim()).filter(Boolean);
