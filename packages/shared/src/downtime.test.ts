import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BookOrbitConnect, BookOrbitReading, KitsuReply, kitsuRows, MediaCreate, mixCatalogs, moveMedia, OpenLibraryReply, openLibraryRows, rankCatalog, RawgReply, rawgRows, statusLabel, WikidataReply, wikidataRows, TmdbReply, tmdbRows, stepMedia } from './index';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');

describe('downtime', () => {
  it('maps Kitsu and TMDB search results and puts matching titles first', () => {
    const kitsu = kitsuRows(KitsuReply.parse(JSON.parse(fixture('kitsu-anime.json'))));
    expect(kitsu[0]).toEqual({ source: 'kitsu', externalId: 'anime:101', kind: 'anime', title: 'Severance Sky', year: 2019, total: 12, coverUrl: 'https://media.kitsu.app/anime/101/small.jpg', summary: 'A sample.' });
    expect(kitsu[1]).toMatchObject({ title: 'Utsuro no Hako', year: null, total: null, coverUrl: null, summary: null });
    const tmdb = tmdbRows(TmdbReply.parse(JSON.parse(fixture('tmdb-multi.json'))));
    expect(tmdb.map((r) => [r.externalId, r.kind, r.title, r.year])).toEqual([['tv:201', 'show', 'Severance', 2022], ['movie:202', 'film', 'The Long Severance', null]]);
    expect(tmdb[0]!.coverUrl).toBe('https://image.tmdb.org/t/p/w342/sev.jpg');
    expect(rankCatalog([kitsu[1]!, tmdb[0]!], ' severance ').map((r) => r.title)).toEqual(['Severance', 'Utsuro no Hako']);
    const id = '0198f000-0000-7000-8000-000000000000';
    for (const r of [...kitsu, ...tmdb]) expect(MediaCreate.safeParse({ id, ...r }).success).toBe(true);
    expect(MediaCreate.safeParse({ id, ...tmdb[0]!, externalId: 'tv:1/../../account' }).success).toBe(false);
    expect(MediaCreate.safeParse({ id, kind: 'show', title: 'x', source: 'tmdb' }).success).toBe(false);
  });

  it('maps books and games, and keeps only the Switch games of Wikidata', () => {
    const books = openLibraryRows(OpenLibraryReply.parse({ docs: [{ key: '/works/OL123W', title: 'Sample novel', author_name: ['A. Author'], first_publish_year: 2020, cover_i: 281, number_of_pages_median: 240 }, { key: '/works/OL4W', title: 'Bare', first_publish_year: 1605, cover_i: -1 }] }));
    expect(books[0]).toEqual({ source: 'openlibrary', externalId: 'book:OL123W', kind: 'book', title: 'Sample novel', year: 2020, total: 240, coverUrl: 'https://covers.openlibrary.org/b/id/281-L.jpg?default=false', summary: 'By A. Author' });
    expect(books[1]).toMatchObject({ year: null, total: null, coverUrl: null, summary: null });
    const games = rawgRows(RawgReply.parse({ results: [{ id: 7, name: 'Sample game', released: '2024-03-01', background_image: 'https://media.rawg.io/7.jpg', platforms: [{ platform: { name: 'Nintendo Switch' } }, { platform: { name: 'PC' } }] }] }));
    expect(games[0]).toMatchObject({ externalId: 'game:7', kind: 'game', year: 2024, summary: 'Nintendo Switch, PC' });
    const on = (id: string) => [{ mainsnak: { datavalue: { value: { id } } } }];
    const wiki = wikidataRows(WikidataReply.parse({ entities: {
      Q1: { labels: { en: { value: 'Switch game' } }, claims: { P400: on('Q19610114'), P577: [{ mainsnak: { datavalue: { value: { time: '+2024-01-01T00:00:00Z' } } } }, { mainsnak: {} }] } },
      Q2: { labels: { en: { value: 'Other game' } }, claims: { P400: on('Q5') } }, Q3: { labels: { en: { value: 'Not a game' } }, claims: {} },
    } }));
    expect(wiki.map((g) => [g.externalId, g.year, g.coverUrl])).toEqual([['game:Q1', 2024, null]]);
    const id = '0198f000-0000-7000-8000-000000000000';
    for (const r of [...books, ...games, ...wiki]) expect(MediaCreate.safeParse({ id, ...r }).success).toBe(true);
    expect(MediaCreate.safeParse({ id, ...books[0]!, externalId: 'book:../../etc' }).success).toBe(false);
    expect(mixCatalogs([[...books], [...games], []]).map((r) => r.title)).toEqual(['Sample novel', 'Sample game', 'Bare']);
    expect([statusLabel('planning', 'game'), statusLabel('completed', 'book')]).toEqual(['Want to play', 'Read']);
  });

  it('moving between lists dates the start and finish once', () => {
    expect(moveMedia({ startedOn: null, finishedOn: null }, 'current', '2026-12-24')).toEqual({ status: 'current', startedOn: '2026-12-24' });
    expect(moveMedia({ startedOn: null, finishedOn: null }, 'completed', '2026-12-24')).toEqual({ status: 'completed', finishedOn: '2026-12-24' });
    expect(moveMedia({ startedOn: '2026-01-01', finishedOn: '2026-02-02' }, 'completed', '2026-12-24')).toEqual({ status: 'completed' });
    expect(moveMedia({ startedOn: null, finishedOn: null }, 'planning', '2026-12-24')).toEqual({ status: 'planning' });
  });

  it('+1 starts, advances and finishes', () => {
    expect(stepMedia({ status: 'planning', progress: 0, total: 12, startedOn: null }, '2026-12-22')).toEqual({ progress: 1, status: 'current', startedOn: '2026-12-22' });
    expect(stepMedia({ status: 'current', progress: 11, total: 12, startedOn: '2026-12-01' }, '2026-12-22')).toEqual({ progress: 12, status: 'completed', finishedOn: '2026-12-22' });
    expect(stepMedia({ status: 'current', progress: 40, total: null, startedOn: '2026-12-01' }, '2026-12-22')).toEqual({ progress: 41, status: 'current' });
  });

  it('checks BookOrbit settings and replies', () => {
    expect(BookOrbitConnect.parse({ url: 'http://192.168.1.20:6060/', apiKey: 'bok_abcdefgh1234' }).url).toBe('http://192.168.1.20:6060');
    expect(BookOrbitConnect.safeParse({ url: 'not an address', apiKey: 'bok_abcdefgh1234' }).error?.issues.map((i) => i.message)).toEqual(['Type the full address, such as http://192.168.1.20:6060']);
    expect(BookOrbitConnect.safeParse({ url: 'file:///etc/passwd', apiKey: 'bok_abcdefgh1234' }).success).toBe(false);
    expect(BookOrbitConnect.safeParse({ url: 'http://me:pw@nas.local', apiKey: 'bok_abcdefgh1234' }).success).toBe(false);
    expect(BookOrbitConnect.safeParse({ url: 'http://nas.local', apiKey: 'sk-123' }).success).toBe(false);
    expect(BookOrbitReading.parse(JSON.parse(fixture('bookorbit-reading.json'))).books[0]).toEqual({ bookId: 'b1', title: 'The Name of the Wind', authors: ['Patrick Rothfuss'], progress: 42, secondsLeft: 36000 });
  });
});
