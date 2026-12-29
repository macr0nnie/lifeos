import { describe, expect, it } from 'vitest';
import { cellFor, refit, TABLE_TEMPLATES, TableCreate, type TableColumn } from './tables';

const c = (type: TableColumn['type'], options?: TableColumn['options']): TableColumn => ({ id: 'x', name: 'X', type, options });

describe('project tables', () => {
  it('stores only values that fit the column', () => {
    expect([cellFor(c('number'), '$1,200'), cellFor(c('number'), 'soon'), cellFor(c('number'), 0)]).toEqual([1200, null, 0]);
    expect([cellFor(c('date'), '2027-01-04'), cellFor(c('date'), '2027-02-30'), cellFor(c('date'), 'Monday')]).toEqual(['2027-01-04', null, null]);
    expect([cellFor(c('link'), 'acme.com/jobs'), cellFor(c('link'), 'javascript:alert(1)')]).toEqual(['https://acme.com/jobs', null]);
    expect([cellFor(c('checkbox'), true), cellFor(c('checkbox'), false), cellFor(c('text'), ' ')]).toEqual([true, null, null]);
  });

  it('carries values over when a column changes type, and drops the rest', () => {
    const status = c('status', [{ id: 'a', name: 'Applied', color: 'blue' }]);
    expect(refit({ x: 'applied' }, [c('text')], [status])).toEqual({ x: 'a' });
    expect(refit({ x: 'a' }, [status], [c('text')])).toEqual({ x: 'Applied' });
    expect(refit({ x: 'a' }, [status], [c('status', [])])).toEqual({});
    expect(refit({ x: 'a', gone: 1 }, [c('text')], [{ ...c('text'), id: 'y' }])).toEqual({});
  });

  it('has templates that are valid tables', () => {
    for (const t of TABLE_TEMPLATES) expect(TableCreate.safeParse({ id: crypto.randomUUID(), projectId: crypto.randomUUID(), ...t }).success).toBe(true);
  });
});
