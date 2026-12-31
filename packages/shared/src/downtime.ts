import { z } from 'zod';
import { Id } from './ids';
import type { IsoDate } from './dates';

export const MEDIA_KINDS = ['anime', 'manga', 'show', 'film'] as const;
export const MEDIA_STATUSES = ['planning', 'current', 'completed'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export type MediaStatus = (typeof MEDIA_STATUSES)[number];
// 'imdb' and 'anilist' only label titles from the old one-time imports.
export const MEDIA_SOURCES = ['manual', 'imdb', 'anilist', 'kitsu', 'tmdb'] as const;
export interface MediaItem {
  id: string; kind: MediaKind; title: string; status: MediaStatus; progress: number; total: number | null; rating: number | null;
  startedOn: IsoDate | null; finishedOn: IsoDate | null; coverUrl: string | null; year: number | null; summary: string | null; notes: string | null; source: (typeof MEDIA_SOURCES)[number]; externalId: string | null;
}
const LABELS = { planning: ['Want to watch', 'Want to read'], current: ['Watching', 'Reading'], completed: ['Watched', 'Read'] } as const;
export const statusLabel = (s: MediaStatus, kind: MediaKind | 'book' | 'all') => LABELS[s][kind === 'manga' || kind === 'book' ? 1 : 0];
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
// +1 episode or chapter: starts a planned item and finishes it at the last one.
export function stepMedia(m: Pick<MediaItem, 'status' | 'progress' | 'total' | 'startedOn'>, today: IsoDate): Partial<MediaItem> {
  const progress = m.total != null ? Math.min(m.total, m.progress + 1) : m.progress + 1;
  const done = m.total != null && progress >= m.total;
  return {
    progress, status: done ? 'completed' : m.status === 'completed' ? 'completed' : 'current',
    ...(m.startedOn ? {} : { startedOn: today }), ...(done ? { finishedOn: today } : {}),
  };
}

// Moving a title between lists fills in the date it was started or finished, unless one is already there.
export const moveMedia = (m: Pick<MediaItem, 'startedOn' | 'finishedOn'>, status: MediaStatus, today: IsoDate): Partial<MediaItem> => ({
  status, ...(status === 'current' && !m.startedOn ? { startedOn: today } : {}), ...(status === 'completed' && !m.finishedOn ? { finishedOn: today } : {}),
});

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
export const CONNECTION_PROVIDERS = ['bookorbit', 'tmdb', 'obsidian', 'google', 'youtube', 'drive', 'googlehealth', 'github', 'steam', 'dekudeals', 'coursera', 'pexels', 'pixabay', 'serpapi'] as const;
export type ConnectionProvider = (typeof CONNECTION_PROVIDERS)[number];
// 'setup': the app id or key is saved, but the sign-in has not been finished.
export interface Connection { provider: ConnectionProvider; status: 'connected' | 'error' | 'revoked' | 'setup'; url: string | null; lastSyncAt: string | null; lastError: string | null; playlistId: string | null }
export interface Book { bookId: string; title: string; authors: string[]; progress: number | null; secondsLeft: number | null }
// Owner-set address of their own server: private addresses are fine, other schemes and embedded logins are not.
export const ServerUrl = z.url({ protocol: /^https?$/, error: 'Type the full address, such as http://192.168.1.20:6060', abort: true }).max(500).refine((u) => { const x = new URL(u); return !x.username && !x.password; }, 'Leave the user name and password out of the address')
  .transform((u) => u.replace(/\/+$/, ''));
export const BookOrbitConnect = z.object({ url: ServerUrl, apiKey: z.string().trim().regex(/^bok_[A-Za-z0-9_-]{8,200}$/, 'BookOrbit API keys start with bok_') });
const ApiKey = z.string().trim().regex(/^[\x21-\x7e]{16,2000}$/, 'That does not look like an API key');
export const TmdbConnect = z.object({ apiKey: ApiKey });
export const PexelsConnect = z.object({ apiKey: ApiKey });
export const PixabayConnect = z.object({ apiKey: ApiKey });
export const SerpApiConnect = z.object({ apiKey: ApiKey });
// Obsidian's "Local REST API" community plugin. It doesn't report the vault's name, which links back into Obsidian need.
export const ObsidianConnect = z.object({ url: ServerUrl, apiKey: ApiKey, vault: z.string().trim().min(1).max(200) });
// What GET /api/v1/dashboard/widgets/currently-reading returns, per BookOrbit's source (not checked against a running server).
export const BookOrbitReading = z.object({
  books: z.array(z.object({
    bookId: z.union([z.string(), z.number()]).transform(String), title: z.string(), authors: z.array(z.string()).default([]),
    progress: z.number().nullable().default(null), secondsLeft: z.number().nullable().default(null),
  })).max(500),
});
