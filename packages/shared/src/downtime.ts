import { z } from 'zod';
import { Id } from './ids';
import type { IsoDate } from './dates';
import { parseCsv } from './money';

export const MEDIA_KINDS = ['anime', 'manga', 'show', 'film'] as const;
export const MEDIA_STATUSES = ['current', 'planning', 'completed', 'paused', 'dropped'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export type MediaStatus = (typeof MEDIA_STATUSES)[number];
export const MEDIA_SOURCES = ['manual', 'imdb', 'anilist', 'kitsu', 'tmdb'] as const;
export interface MediaItem {
  id: string; kind: MediaKind; title: string; status: MediaStatus; progress: number; total: number | null; rating: number | null;
  startedOn: IsoDate | null; finishedOn: IsoDate | null; coverUrl: string | null; year: number | null; summary: string | null; notes: string | null; source: (typeof MEDIA_SOURCES)[number]; externalId: string | null;
}
export const statusLabel = (s: MediaStatus, kind: MediaKind) => (s === 'current' ? (kind === 'manga' ? 'Reading' : 'Watching') : s[0]!.toUpperCase() + s.slice(1));
export const unitLabel = (kind: MediaKind) => (kind === 'manga' ? 'ch' : 'ep');

const Title = z.string().trim().min(1).max(300);
const Count = z.number().int().min(0).max(100_000);
const Fields = {
  kind: z.enum(MEDIA_KINDS), title: Title, status: z.enum(MEDIA_STATUSES), progress: Count, total: Count.nullable(), rating: z.number().int().min(1).max(10).nullable(),
  startedOn: z.iso.date().nullable(), finishedOn: z.iso.date().nullable(), notes: z.string().max(5000).nullable(),
};
const Cover = z.url({ protocol: /^https$/ }).max(500).nullable().default(null);
export const MediaCreate = z.object({
  id: Id, kind: Fields.kind, title: Title, status: Fields.status.default('planning'), total: Fields.total.default(null),
  source: z.enum(['manual', 'kitsu', 'tmdb']).default('manual'), externalId: z.string().regex(/^(anime|manga|tv|movie):\d{1,12}$/).nullable().default(null),
  coverUrl: Cover, year: z.number().int().min(1800).max(2200).nullable().default(null), summary: z.string().max(2000).nullable().default(null),
}).refine((b) => (b.source === 'manual') === (b.externalId === null), 'A catalog title needs its catalog id');
export const MediaPatch = z.object(Fields).partial();
const ImportItem = z.object({
  externalId: z.string().min(1).max(100), kind: Fields.kind, title: Title, status: Fields.status, progress: Count.default(0), total: Fields.total.default(null),
  rating: Fields.rating.default(null), startedOn: Fields.startedOn.default(null), finishedOn: Fields.finishedOn.default(null),
  coverUrl: Cover, notes: Fields.notes.default(null),
});
export type ImportItem = z.input<typeof ImportItem>;
export const MediaImport = z.object({ source: z.enum(['imdb', 'anilist']), items: z.array(ImportItem).max(20_000) });
export const AniListImport = z.object({ username: z.string().trim().regex(/^[A-Za-z0-9_-]{2,40}$/, 'That is not an AniList username') });

// +1 episode or chapter: starts a planned item and finishes it at the last one.
export function stepMedia(m: Pick<MediaItem, 'status' | 'progress' | 'total' | 'startedOn'>, today: IsoDate): Partial<MediaItem> {
  const progress = m.total != null ? Math.min(m.total, m.progress + 1) : m.progress + 1;
  const done = m.total != null && progress >= m.total;
  return {
    progress, status: done ? 'completed' : m.status === 'completed' ? 'completed' : 'current',
    ...(m.startedOn ? {} : { startedOn: today }), ...(done ? { finishedOn: today } : {}),
  };
}

// IMDb ratings or watchlist export. shortcut: column names and Title Type values are from memory, not a real export; check one before trusting it.
export function imdbRows(text: string): ImportItem[] {
  const [head, ...rows] = parseCsv(text.replace(/^\uFEFF/, ''));
  const col = (name: string) => (head ?? []).findIndex((h) => h.trim().toLowerCase() === name);
  const [id, title, type, rating, rated] = ['const', 'title', 'title type', 'your rating', 'date rated'].map(col);
  if (id! < 0 || title! < 0) throw new Error('This does not look like an IMDb export: it needs Const and Title columns');
  return rows.flatMap((r): ImportItem[] => {
    const t = (r[type!] ?? '').toLowerCase();
    if (!/^tt\d+$/.test(r[id!] ?? '') || /episode|game|podcast/.test(t)) return [];
    const score = Number(r[rating!]);
    const scored = Number.isInteger(score) && score >= 1 && score <= 10;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(r[rated!] ?? '') ? r[rated!]! : null;
    return [{ externalId: r[id!]!, title: r[title!]!.trim() || r[id!]!, kind: /series|show/.test(t) ? 'show' : 'film', status: scored ? 'completed' : 'planning', rating: scored ? score : null, finishedOn: scored ? date : null }];
  });
}

// AniList MediaListCollection (public list, POINT_10 scores) to import rows.
export interface AniListEntry {
  status: string; progress: number | null; score: number | null; notes: string | null;
  startedAt: { year: number | null; month: number | null; day: number | null } | null; completedAt: AniListEntry['startedAt'];
  media: { id: number; type: 'ANIME' | 'MANGA'; title: { english: string | null; romaji: string | null }; episodes: number | null; chapters: number | null; coverImage: { medium: string | null } | null };
}
const ANILIST_STATUS: Record<string, MediaStatus> = { CURRENT: 'current', REPEATING: 'current', PLANNING: 'planning', COMPLETED: 'completed', PAUSED: 'paused', DROPPED: 'dropped' };
const fuzzyDate = (d: AniListEntry['startedAt']) => (d?.year && d.month && d.day ? `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}` : null);
export function anilistRows(entries: AniListEntry[]): ImportItem[] {
  return entries.map((e) => {
    const manga = e.media.type === 'MANGA';
    const score = Math.round(e.score ?? 0);
    const cover = e.media.coverImage?.medium ?? null;
    return {
      externalId: `${manga ? 'manga' : 'anime'}:${e.media.id}`, kind: manga ? 'manga' : 'anime', title: (e.media.title.english || e.media.title.romaji || `AniList ${e.media.id}`).slice(0, 300),
      status: ANILIST_STATUS[e.status] ?? 'planning', progress: e.progress ?? 0, total: (manga ? e.media.chapters : e.media.episodes) ?? null,
      rating: score >= 1 && score <= 10 ? score : null, startedOn: fuzzyDate(e.startedAt), finishedOn: fuzzyDate(e.completedAt),
      coverUrl: cover?.startsWith('https://') ? cover : null, notes: e.notes?.slice(0, 5000) || null,
    };
  });
}

// ---------- Catalog search ----------
// Field names come from published client libraries, not a live reply, so everything past the id is optional.
export type CatalogItem = Pick<MediaItem, 'kind' | 'title' | 'total' | 'coverUrl' | 'year' | 'summary'> & { source: 'kitsu' | 'tmdb'; externalId: string };
export interface CatalogSearch { results: CatalogItem[]; problems: string[] }
export const CatalogQuery = z.object({ q: z.string().trim().min(1).max(100) });
const yearOf = (d?: string | null) => (/^\d{4}/.test(d ?? '') ? Number(d!.slice(0, 4)) : null);
const httpsOnly = (u?: string | null) => (u?.startsWith('https://') ? u : null);
const text = z.string().nullish();

export const KitsuReply = z.object({ data: z.array(z.object({
  id: z.string().regex(/^\d+$/), type: z.enum(['anime', 'manga']),
  attributes: z.object({
    canonicalTitle: text, titles: z.record(z.string(), z.string().nullable()).nullish(), startDate: text, synopsis: text,
    episodeCount: z.number().nullish(), chapterCount: z.number().nullish(), posterImage: z.object({ small: text }).nullish(),
  }),
})) });
export const kitsuRows = (r: z.infer<typeof KitsuReply>): CatalogItem[] => r.data.map(({ id, type, attributes: a }) => ({
  source: 'kitsu', externalId: `${type}:${id}`, kind: type, title: (a.titles?.en || a.canonicalTitle || `Kitsu ${id}`).slice(0, 300), year: yearOf(a.startDate),
  total: (type === 'manga' ? a.chapterCount : a.episodeCount) || null, coverUrl: httpsOnly(a.posterImage?.small), summary: a.synopsis?.slice(0, 2000) || null,
}));

export const TmdbReply = z.object({ results: z.array(z.object({
  id: z.number().int(), media_type: z.string(), title: text, name: text, release_date: text, first_air_date: text, poster_path: text, overview: text,
})) });
// People are dropped. Episode counts are not in search results; the API looks one up when a show is added.
export const tmdbRows = (r: z.infer<typeof TmdbReply>): CatalogItem[] => r.results.filter((x) => x.media_type === 'tv' || x.media_type === 'movie').map((x) => ({
  source: 'tmdb', externalId: `${x.media_type}:${x.id}`, kind: x.media_type === 'tv' ? 'show' : 'film', title: (x.title || x.name || `TMDB ${x.id}`).slice(0, 300),
  year: yearOf(x.release_date || x.first_air_date), total: null, coverUrl: x.poster_path ? `https://image.tmdb.org/t/p/w342${x.poster_path}` : null, summary: x.overview?.slice(0, 2000) || null,
}));

// Every catalog answers loosely, so titles that contain the words typed go first.
export function rankCatalog(rows: CatalogItem[], q: string) {
  const has = (r: CatalogItem) => r.title.toLowerCase().includes(q.trim().toLowerCase());
  return [...rows.filter(has), ...rows.filter((r) => !has(r))];
}

// ---------- Connections ----------
export const CONNECTION_PROVIDERS = ['bookorbit', 'tmdb', 'obsidian'] as const;
export type ConnectionProvider = (typeof CONNECTION_PROVIDERS)[number];
export interface Connection { provider: ConnectionProvider; status: 'connected' | 'error' | 'revoked'; url: string | null; lastSyncAt: string | null; lastError: string | null }
export interface Book { bookId: string; title: string; authors: string[]; progress: number | null; secondsLeft: number | null }
// Owner-set address of their own server: private addresses are fine, other schemes and embedded logins are not.
export const ServerUrl = z.url({ protocol: /^https?$/ }).max(500).refine((u) => { const x = new URL(u); return !x.username && !x.password; }, 'Leave the user name and password out of the address')
  .transform((u) => u.replace(/\/+$/, ''));
export const BookOrbitConnect = z.object({ url: ServerUrl, apiKey: z.string().trim().regex(/^bok_[A-Za-z0-9_-]{8,200}$/, 'BookOrbit API keys start with bok_') });
const ApiKey = z.string().trim().regex(/^[\x21-\x7e]{16,2000}$/, 'That does not look like an API key');
export const TmdbConnect = z.object({ apiKey: ApiKey });
// Obsidian's "Local REST API" community plugin. It doesn't report the vault's name, which links back into Obsidian need.
export const ObsidianConnect = z.object({ url: ServerUrl, apiKey: ApiKey, vault: z.string().trim().min(1).max(200) });
// What GET /api/v1/dashboard/widgets/currently-reading returns, per BookOrbit's source (not checked against a running server).
export const BookOrbitReading = z.object({
  books: z.array(z.object({
    bookId: z.union([z.string(), z.number()]).transform(String), title: z.string(), authors: z.array(z.string()).default([]),
    progress: z.number().nullable().default(null), secondsLeft: z.number().nullable().default(null),
  })).max(500),
});
