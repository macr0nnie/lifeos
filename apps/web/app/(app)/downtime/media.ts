import { unitLabel, type Book, type Connection, type MediaItem, type MediaKind } from '@lifeos/shared';

export type DowntimeData = { items: MediaItem[]; bookorbit: (Connection & { books: Book[] }) | null };
export const KIND_LABEL: Record<MediaKind, string> = { anime: 'Anime', manga: 'Manga', show: 'Show', film: 'Film' };
export const SOURCE_LABEL = { manual: 'Added here', imdb: 'Imported from IMDb', anilist: 'Imported from AniList' };
export const progressText = (m: Pick<MediaItem, 'kind' | 'progress' | 'total'>) => (m.kind === 'film' ? '' : `${unitLabel(m.kind)} ${m.progress}${m.total != null ? ` / ${m.total}` : ''}`);
export const synced = (at: string | null) => (at ? new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'never');
