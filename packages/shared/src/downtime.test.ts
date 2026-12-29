import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BookOrbitConnect, BookOrbitReading, KitsuReply, kitsuRows, MediaCreate, moveMedia, rankCatalog, TmdbReply, tmdbRows, stepMedia, OpenLibraryReply, openLibraryRows, WikiSearchReply, WikiEntityReply, wikiSwitchRows, statusLabel } from './index';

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


  it('maps book works and verifies Switch platform without calling any login API', () => {
    const book = openLibraryRows(OpenLibraryReply.parse({docs: [
      {key:'/works/OL123W',title:'Sample novel',author_name:['A. Author'],first_publish_year:2020,cover_i:281,number_of_pages_median:240},
      {key:'/authors/OL456A',title:'Wrong entity'}
    ]}));
    expect(book).toEqual([{source:'openlibrary',externalId:'book:OL123W',kind:'book',title:'Sample novel',year:2020,total:null,coverUrl:'https://covers.openlibrary.org/b/id/281-M.jpg?default=false',summary:'A. Author'}]);
    expect(WikiSearchReply.safeParse({search:[{id:'Q123'}]}).success).toBe(true);
    expect(WikiSearchReply.safeParse({search:[{id:'https://elsewhere.example'}]}).success).toBe(false);
    const claim = (id:string) => ({mainsnak:{datavalue:{value:{id}}}});
    const games = wikiSwitchRows(WikiEntityReply.parse({entities:{
      Q123:{labels:{en:{value:'Sample Switch game'}},claims:{P400:[claim('Q19610114')],P577:[{mainsnak:{datavalue:{value:{time:'+2024-01-01T00:00:00Z'}}}}]}},
      Q456:{labels:{en:{value:'Non-Switch game'}},claims:{P400:[claim('Q1')]}}
    }}));
    expect(games).toEqual([{source:'wikidata',externalId:'game:Q123',kind:'game',title:'Sample Switch game',year:2024,total:null,coverUrl:null,summary:'Nintendo Switch'}]);
    const id='0198f000-0000-7000-8000-000000000000';
    for(const item of [...book,...games]) expect(MediaCreate.safeParse({id,...item}).success).toBe(true);
    expect(MediaCreate.safeParse({id,...games[0],kind:'book'}).success).toBe(false);
    expect(MediaCreate.safeParse({id,...book[0],externalId:'book:../../../etc'}).success).toBe(false);
    expect(statusLabel('planning','game')).toBe('Owned backlog');
    expect(statusLabel('completed','book')).toBe('Read');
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
