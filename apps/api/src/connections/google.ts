import { createHash } from 'node:crypto';
import { and, eq, isNotNull } from 'drizzle-orm';
import { schema, type Db } from '@lifeos/db';
import { CalendarEventsReply, CalendarListReply, GOOGLE_SOURCE, googleEvents, PlaylistItemsReply, PlaylistsReply, playlistVideos, youtubeId, type ImportedEvent, type Playlist } from '@lifeos/shared';
import { removeEventsFrom } from '../common/imported-events';
import type { Tx } from '../common/sync';

const { calendarEvents: ev, connections: cn, learningItems: li } = schema;
type Row = typeof cn.$inferSelect;
export type GoogleGet = (name: string, url: string) => Promise<unknown>;
const YEAR = 365 * 86_400_000;
const CALENDAR = 'https://www.googleapis.com/calendar/v3';
const YOUTUBE = 'https://www.googleapis.com/youtube/v3';

// shortcut: reads at most 20 pages of a list; raise it if a calendar has over 50,000 events in two years or a playlist over 1,000 videos.
export async function pages<T extends { nextPageToken?: string | undefined }>(read: (page: Record<string, string>) => Promise<T>) {
  const out: T[] = [];
  let next: string | undefined;
  do {
    const page = await read(next ? { pageToken: next } : {});
    out.push(page);
    next = page.nextPageToken;
  } while (next && out.length < 20);
  return out;
}

const isGoogle = (source: string) => source.startsWith(GOOGLE_SOURCE);
export const removeGoogleEvents = (tx: Tx, userId: string) => removeEventsFrom(tx, userId, isGoogle);

// Answers whether `write` changed anything. Holding the connection's row makes two syncs take turns, and stops one that outlives Disconnect from bringing its data back.
export async function whileConnected(db: Db, row: Row, write: (tx: Tx) => Promise<boolean>) {
  return db.transaction(async (tx) => {
    const [held] = await tx.select({ id: cn.id }).from(cn).where(eq(cn.id, row.id)).for('update');
    return held ? write(tx) : false;
  });
}

/** The same rows, in any order. */
export function sameRows<T extends object>(a: T[], b: T[]) {
  const text = (rows: T[]) => rows.map((r) => JSON.stringify(Object.entries(r).sort(([x], [y]) => (x < y ? -1 : 1)))).sort().join();
  return text(a) === text(b);
}

// The calendars ticked in Google Calendar, a year back and a year ahead. Everything is read before anything is replaced.
export async function syncCalendar(db: Db, row: Row, get: GoogleGet) {
  const list = CalendarListReply.parse(await get('Google Calendar', `${CALENDAR}/users/me/calendarList?maxResults=250`)).items;
  const timeZone = list.find((c) => c.primary)?.timeZone;
  const found: (ImportedEvent & { sourceFile: string })[] = [];
  for (const c of list.filter((x) => x.selected)) {
    const query = { singleEvents: 'true', maxResults: '2500', timeMin: new Date(Date.now() - YEAR).toISOString(), timeMax: new Date(Date.now() + YEAR).toISOString(), ...(timeZone ? { timeZone } : {}) };
    const replies = await pages(async (page) => CalendarEventsReply.parse(await get('Google Calendar', `${CALENDAR}/calendars/${encodeURIComponent(c.id)}/events?${new URLSearchParams({ ...query, ...page })}`)));
    const sourceFile = `${GOOGLE_SOURCE}${c.summary}`.slice(0, 120);
    found.push(...replies.flatMap(googleEvents).map((e) => ({ ...e, sourceFile })));
  }
  return whileConnected(db, row, async (tx) => {
    const saved = (await tx.select({ uid: ev.sourceUid, title: ev.title, date: ev.date, endDate: ev.endDate, startTime: ev.startTime, endTime: ev.endTime, sourceFile: ev.sourceFile }).from(ev).where(and(eq(ev.userId, row.userId), isNotNull(ev.sourceFile)))).filter((e) => isGoogle(e.sourceFile!));
    if (sameRows(saved, found)) return false;
    await removeGoogleEvents(tx, row.userId);
    for (let i = 0; i < found.length; i += 500) {
      await tx.insert(ev).values(found.slice(i, i + 500).map(({ uid, ...e }) => ({ ...e, id: crypto.randomUUID(), userId: row.userId, sourceUid: uid })));
    }
    return true;
  });
}

// The same video always gets the same id, so a later sync neither doubles it nor brings back one you deleted.
function videoItemId(userId: string, videoId: string) {
  const h = createHash('sha256').update(`youtube:${userId}:${videoId}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export async function syncPlaylist(db: Db, row: Row, playlistId: string, get: GoogleGet) {
  const replies = await pages(async (page) => PlaylistItemsReply.parse(await get('YouTube', `${YOUTUBE}/playlistItems?${new URLSearchParams({ part: 'snippet', maxResults: '50', playlistId, ...page })}`)));
  return whileConnected(db, row, async (tx) => {
    const saved = await tx.select({ url: li.url }).from(li).where(and(eq(li.userId, row.userId), eq(li.kind, 'video')));
    const have = new Set(saved.map((s) => s.url && youtubeId(s.url)));
    const videos = replies.flatMap(playlistVideos).filter((v) => !have.has(v.videoId));
    if (!videos.length) return false;
    const added = await tx.insert(li).values(videos.map((v) => ({
      id: videoItemId(row.userId, v.videoId), userId: row.userId, title: v.title, kind: 'video' as const, provider: 'YouTube', url: `https://www.youtube.com/watch?v=${v.videoId}`,
    }))).onConflictDoNothing().returning({ id: li.id });
    return added.length > 0;
  });
}

export async function readPlaylists(get: GoogleGet): Promise<Playlist[]> {
  const replies = await pages(async (page) => PlaylistsReply.parse(await get('YouTube', `${YOUTUBE}/playlists?${new URLSearchParams({ part: 'snippet,contentDetails', mine: 'true', maxResults: '50', ...page })}`)));
  return replies.flatMap((r) => r.items.map((p) => ({ id: p.id, title: p.snippet.title, count: p.contentDetails?.itemCount ?? null })));
}
