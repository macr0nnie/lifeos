import { describe, expect, it } from 'vitest';
import { IcsImport, parseIcs, csvDate, csvAmount, csvRows, parseCsvDetailed, WishCreate, WishPatch } from './index';

describe('safe imports and wish images', () => {
  it('accepts HTTPS product images, never HTTP', () => {
    const imageUrl='https://cdn.test/product.png';
    expect(WishCreate.safeParse({id:'7f1c4a4e-8a0c-4a7c-9a4c-3d1f2e9b6a10',title:'Camera',imageUrl}).success).toBe(true);
    expect(WishPatch.safeParse({imageUrl:'http://cdn.test/product.png'}).success).toBe(false);
  });
  it('refuses empty replacements and malformed calendar dates, times, or envelopes', () => {
    expect(IcsImport.safeParse({file:'old.ics',events:[]}).success).toBe(false);
    expect(parseIcs('BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20260230\nSUMMARY:Invalid\nEND:VEVENT\nEND:VCALENDAR').events).toEqual([]);
    expect(parseIcs('BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20261215T296000\nSUMMARY:Invalid\nEND:VEVENT\nEND:VCALENDAR').events).toEqual([]);
    expect(parseIcs('BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20261215\nSUMMARY:Truncated\nEND:VEVENT').events).toEqual([]);
  });
  it('rejects malformed money amounts and dates instead of silently converting them', () => {
    expect(csvDate('2026-02-30')).toBeNull();
    expect(csvAmount('1-2')).toBeNull();
    expect(csvAmount('()')).toBeNull();
    expect(csvAmount('1e3')).toBeNull();
    expect(csvAmount('12,34')).toBeNull();
    expect(csvAmount('($1,234.50)')).toBe(-123450);
    const parsed = csvRows([['Date','Description','Debit','Credit'],['2026-12-01','Shop','nonsense','10.00']], {header:true,date:0,payee:1,debit:2,credit:3});
    expect(parsed.rows).toEqual([]);
    expect(parsed.unread).toHaveLength(1);
    expect(parseCsvDetailed('a,"missing close').error).toBeTruthy();
  });
});
