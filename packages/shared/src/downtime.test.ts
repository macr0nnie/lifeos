import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { anilistRows, BookOrbitConnect, BookOrbitReading, imdbRows, KitsuReply, kitsuRows, MediaCreate, MediaImport, rankCatalog, TmdbReply, tmdbRows, stepMedia, type AniListEntry } from './index';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');
const entries = (name: string) => (JSON.parse(fixture(name)).data.MediaListCollection.lists as { entries: AniListEntry[] }[]).flatMap((l) => l.entries);

describe('downtime', () => {
  it('reads IMDb ratings and watchlist exports, skipping episodes', () => {
    const rated = imdbRows(fixture('imdb-ratings.csv'));
    expect(rated).toEqual([
      { externalId: 'tt0245429', title: 'Spirited Away', kind: 'film', status: 'completed', rating: 10, finishedOn: '2026-03-14' },
      { externalId: 'tt0903747', title: 'Breaking Bad', kind: 'show', status: 'completed', rating: 9, finishedOn: '2025-11-02' },
    ]);
    const watch = imdbRows(fixture('imdb-watchlist.csv'));
    expect(watch.map((r) => [r.title, r.kind, r.status])).toEqual([['Coco', 'film', 'planning'], ['Dark', 'show', 'planning'], ['Spirited Away', 'film', 'completed']]);
    expect(MediaImport.safeParse({ source: 'imdb', items: watch }).success).toBe(true);
    expect(() => imdbRows('Date,Description,Amount\n2026-01-01,x,1')).toThrow(/IMDb export/);
  });

  it('maps AniList anime and manga lists', () => {
    const rows = anilistRows([...entries('anilist-anime.json'), ...entries('anilist-manga.json')]);
    expect(rows[0]).toMatchObject({ externalId: 'anime:154587', kind: 'anime', title: "Frieren: Beyond Journey's End", status: 'current', progress: 7, total: 28, rating: null, startedOn: '2026-12-01', finishedOn: null });
    expect(rows[1]).toMatchObject({ title: 'Cowboy Bebop', status: 'current', rating: 9, notes: 'second watch', coverUrl: null });
    expect(rows[2]).toMatchObject({ status: 'completed', rating: 9, startedOn: null, finishedOn: '2024-09-20', coverUrl: null, notes: null });
    expect(rows[4]).toMatchObject({ externalId: 'manga:30013', kind: 'manga', status: 'paused', progress: 112, total: null });
    expect(rows[5]).toMatchObject({ kind: 'manga', status: 'planning', total: 97 });
    expect(MediaImport.safeParse({ source: 'anilist', items: rows }).success).toBe(true);
  });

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

  it('+1 starts, advances and finishes', () => {
    expect(stepMedia({ status: 'planning', progress: 0, total: 12, startedOn: null }, '2026-12-22')).toEqual({ progress: 1, status: 'current', startedOn: '2026-12-22' });
    expect(stepMedia({ status: 'current', progress: 11, total: 12, startedOn: '2026-12-01' }, '2026-12-22')).toEqual({ progress: 12, status: 'completed', finishedOn: '2026-12-22' });
    expect(stepMedia({ status: 'current', progress: 40, total: null, startedOn: '2026-12-01' }, '2026-12-22')).toEqual({ progress: 41, status: 'current' });
  });

  it('checks BookOrbit settings and replies', () => {
    expect(BookOrbitConnect.parse({ url: 'http://192.168.1.20:6060/', apiKey: 'bok_abcdefgh1234' }).url).toBe('http://192.168.1.20:6060');
    expect(BookOrbitConnect.safeParse({ url: 'file:///etc/passwd', apiKey: 'bok_abcdefgh1234' }).success).toBe(false);
    expect(BookOrbitConnect.safeParse({ url: 'http://me:pw@nas.local', apiKey: 'bok_abcdefgh1234' }).success).toBe(false);
    expect(BookOrbitConnect.safeParse({ url: 'http://nas.local', apiKey: 'sk-123' }).success).toBe(false);
    expect(BookOrbitReading.parse(JSON.parse(fixture('bookorbit-reading.json'))).books[0]).toEqual({ bookId: 'b1', title: 'The Name of the Wind', authors: ['Patrick Rothfuss'], progress: 42, secondsLeft: 36000 });
  });
});
