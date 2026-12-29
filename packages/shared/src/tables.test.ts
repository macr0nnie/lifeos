import { describe, expect, it } from 'vitest';
import { cellFor, filterChoices, groupsOf, makeView, refit, rowsIn, TABLE_TEMPLATES, TableCreate, TablePatch, tableFromCsv, totalOf, viewsOf, type TableColumn, type TableRow } from './tables';

const c = (type: TableColumn['type'], options?: TableColumn['options']): TableColumn => ({ id: 'x', name: 'X', type, options });

describe('project tables', () => {
  it('stores only values that fit the column', () => {
    expect([cellFor(c('number'), '$1,200'), cellFor(c('number'), 'soon'), cellFor(c('number'), 0)]).toEqual([1200, null, 0]);
    expect([cellFor(c('date'), '2027-01-04'), cellFor(c('date'), '2027-02-30'), cellFor(c('date'), 'Monday')]).toEqual(['2027-01-04', null, null]);
    expect([cellFor(c('link'), 'acme.com/jobs'), cellFor(c('link'), 'javascript:alert(1)')]).toEqual(['https://acme.com/jobs', null]);
    expect([cellFor(c('date'), 'January 4, 2027'), cellFor(c('date'), 'Jan 4, 2027 3:00 PM'), cellFor(c('date'), 'Foo 4, 2027')]).toEqual(['2027-01-04', '2027-01-04', null]);
    expect([cellFor(c('email'), 'a@b.co'), cellFor(c('email'), 'a.b'), cellFor(c('phone'), '+1 (416) 555-0100'), cellFor(c('phone'), 'call me')]).toEqual(['a@b.co', null, '+1 (416) 555-0100', null]);
    expect([cellFor(c('checkbox'), true), cellFor(c('checkbox'), false), cellFor(c('text'), ' ')]).toEqual([true, null, null]);
  });

  it('carries values over when a column changes type, and drops the rest', () => {
    const status = c('status', [{ id: 'a', name: 'Applied', color: 'blue' }]);
    expect(refit({ x: 'applied' }, [c('text')], [status])).toEqual({ x: 'a' });
    expect(refit({ x: 'a' }, [status], [c('text')])).toEqual({ x: 'Applied' });
    expect(refit({ x: 'a' }, [status], [c('status', [])])).toEqual({});
    const tags = c('tags', [{ id: 'r', name: 'Remote', color: 'blue' }, { id: 'g', name: 'Games', color: 'red' }]);
    expect(refit({ x: 'games, remote' }, [c('text')], [tags])).toEqual({ x: ['g', 'r'] });
    expect(refit({ x: 'games, office' }, [c('text')], [tags])).toEqual({});
    expect(refit({ x: ['g', 'r'] }, [tags], [c('text')])).toEqual({ x: 'Games, Remote' });
    expect(refit({ x: ['g', 'r'] }, [tags], [{ ...tags, options: tags.options!.slice(0, 1) }])).toEqual({ x: ['r'] });
    expect(refit({ x: ['f1'] }, [c('files')], [c('text')])).toEqual({});
    expect(refit({ x: 'a', gone: 1 }, [c('text')], [{ ...c('text'), id: 'y' }])).toEqual({});
  });

  it('has templates that are valid tables', () => {
    for (const t of TABLE_TEMPLATES) expect(TableCreate.safeParse({ id: crypto.randomUUID(), projectId: crypto.randomUUID(), ...t }).success).toBe(true);
  });

  describe('views', () => {
    const today = '2026-12-29';
    const columns: TableColumn[] = [
      { id: 'n', name: 'Name', type: 'text' }, { id: 's', name: 'Status', type: 'status', options: [{ id: 'a', name: 'Applied', color: 'blue' }, { id: 'o', name: 'Offer', color: 'green' }] },
      { id: 't', name: 'Tags', type: 'tags', options: [{ id: 'r', name: 'Remote', color: 'blue' }, { id: 'g', name: 'Games', color: 'red' }] }, { id: 'd', name: 'Due', type: 'date' }, { id: 'p', name: 'Pay', type: 'number' },
    ];
    const row = (id: string, cells: TableRow['cells'], sortOrder = 0): TableRow => ({ id, tableId: 't', cells, sortOrder, notePath: null, updatedAt: '' });
    const rows = [row('1', { n: 'Acme', s: 'a', t: ['r', 'g'], d: '2026-12-01', p: 90 }, 1), row('2', { n: 'Birch', s: 'o', t: ['r'], d: '2027-01-02', p: 100 }, 2), row('3', { n: 'Cedar' }, 3)];
    const view = makeView('v', 'V', 'table');
    const ids = (v: Partial<typeof view>, find = '') => rowsIn({ ...view, ...v }, columns, rows, today, find).map((r) => r.id).join('');
    const by = (column: string, ...values: string[]) => ids({ filters: [{ column, values }] });

    it('filter, sort and search', () => {
      expect([by('s', 'o'), by('s', 'o', ''), by('s'), by('s', 'deleted'), by('gone', 'x')]).toEqual(['2', '23', '123', '123', '123']);
      expect([by('t', 'g'), by('d', 'overdue'), by('d', 'week'), by('d', ''), by('n', 'Acme', 'Cedar'), by('p', 'any')]).toEqual(['1', '1', '2', '3', '13', '12']);
      expect(ids({ filters: [{ column: 'p', values: [], min: 95 }] })).toBe('2');
      expect([ids({ sort: { id: 'p', down: true } }), ids({ sort: { id: 'p', down: false } }), ids({}, 'games ac')]).toEqual(['213', '123', '1']);
      expect(filterChoices(columns[0]!, rows).map((x) => x.name)).toEqual(['Acme', 'Birch', 'Cedar', 'Empty']);
    });

    it('group and add up', () => {
      expect(groupsOf(columns[2]!, rows).map((g) => [g.name, g.rows.length])).toEqual([['Remote', 2], ['Games', 1], ['No tags', 1]]);
      const total = (t: 'count' | 'sum' | 'average' | 'next', i: number) => totalOf(t, columns[i]!, rows, today);
      expect([total('count', 0), total('count', 4), total('sum', 4), total('average', 4), total('next', 3), totalOf('average', columns[4]!, [], today)]).toEqual([3, 2, 190, 95, '2027-01-02', null]);
    });

    it('start with the ones that suit the columns, and can be saved', () => {
      expect(viewsOf({ views: [], columns }).map((v) => v.as)).toEqual(['table', 'board', 'calendar']);
      expect(viewsOf({ views: [], columns: columns.slice(0, 1) }).map((v) => v.as)).toEqual(['table']);
      expect(TablePatch.safeParse({ views: viewsOf({ views: [], columns }) }).success).toBe(true);
    });
  });

  it('makes a table from a Notion CSV and never drops a value', () => {
    const csv = '\ufeffCompany,Status,Tags,Applied,Pay,Remote,Site,Contact,Phone,Zip\r\n'
      + 'Acme,Applied,"Remote, Games","December 10, 2026 3:00 PM","$90,000",Yes,https://acme.com,a@acme.com,416-555-0100,01234\r\n'
      + 'Birch,Applied,Remote,"December 12, 2026",,No,,,,\r\n"Cedar, Inc.",Offer,"Games, Remote",,"$1,000",No,,,,\r\nDune,Offer,Games,,,Yes,,,,\r\n';
    const t = tableFromCsv(`Job hunt ${'0a'.repeat(16)}_all.csv`, csv)!;
    expect(t.name).toBe('Job hunt');
    expect(t.columns.map((x) => x.type)).toEqual(['text', 'status', 'tags', 'date', 'number', 'checkbox', 'link', 'email', 'phone', 'text']);
    expect(t.rows[0]).toEqual({ c0: 'Acme', c1: 'o0', c2: ['o0', 'o1'], c3: '2026-12-10', c4: 90000, c5: true, c6: 'https://acme.com', c7: 'a@acme.com', c8: '416-555-0100', c9: '01234' });
    expect(t.rows[2]!.c0).toBe('Cedar, Inc.');
    expect(t.notes).toEqual(['Times and end dates in “Applied” were left out.']);
    expect(TableCreate.safeParse({ id: crypto.randomUUID(), projectId: null, ...t }).success).toBe(true);
    expect(tableFromCsv('x.csv', 'Name,When\nA,soon\nB,2027-01-04')!.columns[1]!.type).toBe('text');
    expect(tableFromCsv('x.csv', '')).toBeNull();
  });
});
