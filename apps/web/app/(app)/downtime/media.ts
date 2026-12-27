import { unitLabel, type Book, type Connection, type DekuGame, type MediaItem, type MediaKind, type SteamGame } from '@lifeos/shared';

export type DowntimeData = { items: MediaItem[]; tmdb: boolean; bookorbit: (Connection & { books: Book[] }) | null; steam: (Connection & { games: SteamGame[] }) | null; dekudeals: (Connection & { games: DekuGame[] }) | null };
export const KIND_LABEL: Record<MediaKind, string> = { anime: 'Anime', manga: 'Manga', show: 'Show', film: 'Film' };
export const SOURCE_LABEL = { manual: 'Added here', imdb: 'Imported from IMDb', anilist: 'Imported from AniList', kitsu: 'From Kitsu', tmdb: 'From TMDB' };
export const progressText = (m: Pick<MediaItem, 'kind' | 'status' | 'progress' | 'total'>) => (m.kind === 'film' || m.status !== 'current' ? '' : `${unitLabel(m.kind)} ${m.progress}${m.total != null ? ` / ${m.total}` : ''}`);
export const hours = (minutes: number) => `${(minutes / 60).toFixed(minutes < 600 ? 1 : 0)} h`;
export const synced = (at: string | null) => (at ? new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'never');
