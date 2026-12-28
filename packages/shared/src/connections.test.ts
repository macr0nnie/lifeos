import { describe, expect, it } from 'vitest';
import { CalendarEventsReply, CourseraConnect, courseraDeadlines, DekuConnect, dekuGames, DekuReply, googleEvents, IcsImport, PlaylistItemsReply, playlistVideos, SteamGamesReply, steamRecent, youtubeId } from './index';

const events = (...items: object[]) => googleEvents(CalendarEventsReply.parse({ items: items.map((e, i) => ({ id: `e${i}`, summary: 'X', ...e })) }));
const timed = (from: string, to: string) => events({ start: { dateTime: `${from}:00-05:00` }, end: { dateTime: `${to}:00-05:00` } })[0];

describe('Google Calendar events', () => {
  it('reads all-day events, whose end day is not included', () => {
    expect(events({ start: { date: '2026-12-25' }, end: { date: '2026-12-26' } })[0]).toMatchObject({ date: '2026-12-25', endDate: null, startTime: null });
    expect(events({ start: { date: '2026-12-25' }, end: { date: '2026-12-28' } })[0]).toMatchObject({ date: '2026-12-25', endDate: '2026-12-27' });
  });
  it('keeps clock times, past midnight too, and gives longer or empty ones a place', () => {
    expect(timed('2026-12-24T15:00', '2026-12-24T16:30')).toMatchObject({ date: '2026-12-24', endDate: null, startTime: '15:00', endTime: '16:30' });
    expect(timed('2026-12-31T22:00', '2027-01-01T01:00')).toMatchObject({ date: '2026-12-31', endDate: '2027-01-01', startTime: '22:00', endTime: '01:00' });
    expect(timed('2026-12-24T22:00', '2026-12-25T00:00')).toMatchObject({ date: '2026-12-24', endDate: '2026-12-25', endTime: '00:00' });
    expect(timed('2026-12-24T23:45', '2026-12-24T23:45')).toMatchObject({ startTime: '23:45', endTime: '00:15', endDate: '2026-12-25' });
    expect(timed('2026-12-24T09:00', '2026-12-26T17:00')).toMatchObject({ date: '2026-12-24', endDate: '2026-12-26', startTime: null, endTime: null });
    expect(timed('2026-12-24T00:00', '2026-12-25T00:00')).toMatchObject({ date: '2026-12-24', endDate: null, startTime: null });
  });
  it('leaves out cancelled and declined events, and names untitled ones', () => {
    const day = { start: { date: '2026-12-25' }, end: { date: '2026-12-26' } };
    expect(events({ ...day, status: 'cancelled' }, { ...day, attendees: [{ self: true, responseStatus: 'declined' }] }, { ...day, summary: undefined })).toMatchObject([{ title: '(No title)' }]);
  });
  it('does not let a file pose as a Google calendar', () => {
    expect(IcsImport.safeParse({ file: 'Google · Work', events: [] }).success).toBe(false);
  });
});

it('finds the video in every kind of YouTube link', () => {
  for (const u of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3', 'https://m.youtube.com/watch?list=PL1&v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ?si=x', 'https://youtube.com/shorts/dQw4w9WgXcQ']) expect(youtubeId(u)).toBe('dQw4w9WgXcQ');
  expect(youtubeId('https://www.youtube.com/playlist?list=PL1')).toBeNull();
  expect(youtubeId('https://evil.com/watch?v=dQw4w9WgXcQ')).toBeNull();
});

it('skips removed videos in a playlist', () => {
  const item = (title: string, videoId: string) => ({ snippet: { title, resourceId: { videoId } } });
  expect(playlistVideos(PlaylistItemsReply.parse({ items: [item('Rigging', 'a'), item('Private video', 'b'), item('Deleted video', 'c')] }))).toEqual([{ videoId: 'a', title: 'Rigging' }]);
});

it('lists recent Steam games, and tells a hidden library from an idle one', () => {
  const reply = (response: object) => steamRecent(SteamGamesReply.parse({ response }));
  expect(reply({ games: [{ appid: 1, name: 'A', playtime_forever: 900, playtime_2weeks: 30 }, { appid: 2, name: 'B', playtime_forever: 50 }, { appid: 3, name: 'C', playtime_forever: 90, playtime_2weeks: 60 }] })?.map((g) => g.name)).toEqual(['C', 'A']);
  expect(reply({ game_count: 1, games: [{ appid: 2 }] })).toEqual([]);
  expect(reply({})).toBeNull();
});

describe('Deku Deals', () => {
  it('accepts only its own share links, and tidies them', () => {
    for (const u of ['https://www.dekudeals.com/wishlist/abc123', 'https://dekudeals.com/wishlist/abc123/?x=1', 'https://www.dekudeals.com/wishlist/abc123.json']) expect(DekuConnect.parse({ url: u }).url).toBe('https://www.dekudeals.com/wishlist/abc123');
    for (const u of ['https://www.dekudeals.com/wishlist', 'https://www.dekudeals.com.evil.com/wishlist/a', 'http://localhost/wishlist/a', 'https://www.dekudeals.com/wishlist/../account']) expect(DekuConnect.safeParse({ url: u }).success).toBe(false);
  });
  it('reads both shapes, and drops links to anywhere else', () => {
    const items = [{ name: 'Hades', link: 'https://www.dekudeals.com/items/hades', platform: 'Switch', format: 'digital' }, { name: 'X', link: 'javascript:alert(1)' }];
    const want = [{ name: 'Hades', link: 'https://www.dekudeals.com/items/hades', platform: 'Switch', format: 'digital' }, { name: 'X', link: null, platform: null, format: null }];
    expect(dekuGames(DekuReply.parse({ items }))).toEqual(want);
    expect(dekuGames(DekuReply.parse(items))).toEqual(want);
    expect(DekuReply.safeParse({ error: 'gone' }).success).toBe(false);
  });
});

describe('Coursera', () => {
  it('accepts only its own calendar links, and always reads them over https', () => {
    const timeZone = 'America/Toronto';
    for (const u of ['http://www.coursera.org', 'https://www.coursera.org', 'webcal://www.coursera.org']) expect(CourseraConnect.parse({ url: `${u}/api/rest/v1/learnercalendars/12/ab-3`, timeZone }).url).toBe('https://www.coursera.org/api/rest/v1/learnercalendars/12/ab-3');
    for (const url of ['https://www.coursera.org/learn/apis', 'https://www.coursera.org.evil.com/api/rest/v1/learnercalendars/12/ab', 'https://evil.com/?https://www.coursera.org/api/rest/v1/learnercalendars/12/ab']) expect(CourseraConnect.safeParse({ url, timeZone }).success).toBe(false);
    expect(CourseraConnect.safeParse({ url: 'https://www.coursera.org/api/rest/v1/learnercalendars/12/ab', timeZone: 'Moon' }).success).toBe(false);
  });
  it('names what is due, at its end, in your time zone', () => {
    const ics = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'DTSTART:20261229T040059Z', 'DTEND:20261229T045959Z', 'SUMMARY:Assignment Due -- APIs', 'UID:c1~a\\,b',
      'DESCRIPTION:APIs -- Week 3\\nhttps://www.coursera.org/learn/apis/home/week', ' /3\\n\\nYou have 2 items due\\n - Module quiz: REST \\n - Lab: Roles\\, Orders\\n\\nStay on track!',
      'BEGIN:VALARM', 'DESCRIPTION:Event Reminder', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    expect(courseraDeadlines(ics, 'America/Toronto')).toEqual([{ uid: 'c1~a,b', title: 'Module quiz: REST, Lab: Roles, Orders · APIs', url: 'https://www.coursera.org/learn/apis/home/week/3', date: '2026-12-28', time: '23:59' }]);
    expect(courseraDeadlines('<html>', 'America/Toronto')).toBeNull();
  });
});
