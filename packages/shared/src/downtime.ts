import { z } from 'zod';
import { Id } from './ids';
import type { IsoDate } from './dates';

export const MEDIA_KINDS = ['anime', 'manga', 'show', 'film', 'book', 'game'] as const;
export const MEDIA_STATUSES = ['planning', 'current', 'completed'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export type MediaStatus = (typeof MEDIA_STATUSES)[number];
// 'imdb' and 'anilist' only label titles from the old one-time imports.
export const MEDIA_SOURCES = ['manual', 'imdb', 'anilist', 'kitsu', 'tmdb', 'openlibrary', 'wikidata'] as const;
export interface MediaItem {
  id: string; kind: MediaKind; title: string; status: MediaStatus; progress: number; total: number | null; rating: number | null;
  startedOn: IsoDate | null; finishedOn: IsoDate | null; coverUrl: string | null; year: number | null; summary: string | null; notes: string | null; source: (typeof MEDIA_SOURCES)[number]; externalId: string | null;
}
const LABELS = { planning: ['Want to watch', 'Want to read', 'Owned backlog'], current: ['Watching', 'Reading', 'Playing'], completed: ['Watched', 'Read', 'Played'] } as const;
export const statusLabel = (s: MediaStatus, kind: MediaKind | 'all') => LABELS[s][kind === 'game' ? 2 : kind === 'manga' || kind === 'book' ? 1 : 0];
export const unitLabel = (kind: MediaKind) => (kind === 'book' ? 'page' : kind === 'manga' ? 'ch' : 'ep');

const Title = z.string().trim().min(1).max(300);
const Count = z.number().int().min(0).max(100_000);
const Fields = {
  kind: z.enum(MEDIA_KINDS), title: Title, status: z.enum(MEDIA_STATUSES), progress: Count, total: Count.nullable(), rating: z.number().int().min(1).max(10).nullable(),
  startedOn: z.iso.date().nullable(), finishedOn: z.iso.date().nullable(), notes: z.string().max(5000).nullable(),
};
const Cover = z.url({ protocol: /^https$/ }).max(500).nullable().default(null);
export const MediaCreate = z.object({
  id: Id, kind: Fields.kind, title: Title, status: Fields.status.default('planning'), today: z.iso.date().optional(), total: Fields.total.default(null),
  source: z.enum(['manual', 'kitsu', 'tmdb', 'openlibrary', 'wikidata']).default('manual'), externalId: z.string().max(40).nullable().default(null),
  coverUrl: Cover, year: z.number().int().min(1800).max(2200).nullable().default(null), summary: z.string().max(2000).nullable().default(null),
}).refine((b) => {
  const id = b.externalId ?? '';
  if (b.source === 'manual') return b.externalId === null;
  if (b.source === 'kitsu') return (b.kind === 'anime' || b.kind === 'manga') && new RegExp('^' + b.kind + ':\\d{1,12}$').test(id);
  if (b.source === 'tmdb') return (b.kind === 'show' && /^tv:\d{1,12}$/.test(id)) || (b.kind === 'film' && /^movie:\d{1,12}$/.test(id));
  if (b.source === 'openlibrary') return b.kind === 'book' && /^book:OL\d{1,12}W$/.test(id);
  return b.kind === 'game' && /^game:Q[1-9]\d{0,11}$/.test(id);
}, 'A catalog title needs a matching catalog id');
export const MediaPatch = z.object({ ...Fields, coverUrl: z.url({ protocol: /^https$/ }).max(500).nullable() }).partial();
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
export type CatalogItem = Pick<MediaItem, 'kind' | 'title' | 'total' | 'coverUrl' | 'year' | 'summary'> & { source: 'kitsu' | 'tmdb' | 'openlibrary' | 'wikidata'; externalId: string };
export interface CatalogSearch { results: CatalogItem[]; problems: string[] }
export const CatalogQuery = z.object({ q: z.string().trim().min(1).max(100), kind: z.enum(MEDIA_KINDS).optional() });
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
export const CONNECTION_PROVIDERS = ['bookorbit', 'tmdb', 'obsidian', 'google', 'youtube', 'drive', 'googlehealth', 'github', 'steam', 'dekudeals', 'coursera'] as const;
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
// Obsidian's "Local REST API" community plugin. It doesn't report the vault's name, which links back into Obsidian need.
export const ObsidianConnect = z.object({ url: ServerUrl, apiKey: ApiKey, vault: z.string().trim().min(1).max(200) });
// What GET /api/v1/dashboard/widgets/currently-reading returns, per BookOrbit's source (not checked against a running server).
export const BookOrbitReading = z.object({
  books: z.array(z.object({
    bookId: z.union([z.string(), z.number()]).transform(String), title: z.string(), authors: z.array(z.string()).default([]),
    progress: z.number().nullable().default(null), secondsLeft: z.number().nullable().default(null),
  })).max(500),
});


// Open Library returns work IDs, cover IDs and author names from its public search endpoint.
export const OpenLibraryReply = z.object({ docs: z.array(z.object({
  key: z.string(), title: z.string(), author_name: z.array(z.string()).nullish(),
  first_publish_year: z.number().int().nullish(), cover_i: z.number().int().positive().nullish(),
  number_of_pages_median: z.number().int().positive().nullish(),
})) });
export const openLibraryRows = (r: z.infer<typeof OpenLibraryReply>): CatalogItem[] => r.docs.flatMap(d => {
  const id = d.key.replace('/works/', '');
  if (!/^OL\d{1,12}W$/.test(id) || !d.title.trim()) return [];
  return [{ source: 'openlibrary', externalId: 'book:' + id, kind: 'book', title: d.title.slice(0, 300),
    year: d.first_publish_year && d.first_publish_year >= 1800 && d.first_publish_year <= 2200 ? d.first_publish_year : null,
    total: null, coverUrl: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg?default=false` : null,
    summary: d.author_name?.join(', ').slice(0, 2000) || null }];
});

// Search labels first, then verify the Switch platform statement in the entity. No invented covers.
export const WikiSearchReply = z.object({ search: z.array(z.object({ id: z.string().regex(/^Q[1-9]\d{0,11}$/) })) });
const WikiValue = z.object({ mainsnak: z.object({ datavalue: z.object({ value: z.unknown() }).optional() }) });
export const WikiEntityReply = z.object({ entities: z.record(z.string(), z.object({
  labels: z.object({ en: z.object({ value: z.string() }).optional() }).optional(),
  descriptions: z.object({ en: z.object({ value: z.string() }).optional() }).optional(),
  claims: z.record(z.string(), z.array(WikiValue)).optional(),
})) });
export const wikiSwitchRows = (r: z.infer<typeof WikiEntityReply>): CatalogItem[] => Object.entries(r.entities).flatMap(([id, e]) => {
  const values = (p: string) => e.claims?.[p]?.map(v => v.mainsnak.datavalue?.value) ?? [];
  const platform = values('P400').some(v => typeof v === 'object' && v !== null && 'id' in v && v.id === 'Q19610114');
  const title = e.labels?.en?.value?.trim();
  if (!platform || !title || !/^Q[1-9]\d{0,11}$/.test(id)) return [];
  const dated = values('P577').flatMap(v => typeof v === 'object' && v !== null && 'time' in v && typeof v.time === 'string' ? [Number(v.time.match(/^\+(\d{4})-/)?.[1])] : []).filter(y => y >= 1800 && y <= 2200);
  // P18 may be a photo/logo rather than a game cover. Leave it blank rather than misrepresenting it.
  return [{ source: 'wikidata', externalId: 'game:' + id, kind: 'game', title: title.slice(0, 300), year: dated.length ? Math.min(...dated) : null,
    total: null, coverUrl: null, summary: e.descriptions?.en?.value?.slice(0, 2000) || 'Nintendo Switch' }];
});
