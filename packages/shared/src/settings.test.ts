import { describe, expect, it } from 'vitest';
import { defaultLayout, WIDGETS } from './home';
import { AppSettings, APP_DEFAULTS, currencyFor, NEW_ACCOUNT, PAGE_IDS, showsPage, type PageId } from './settings';

describe('app settings', () => {
  it('guesses a currency from the language', () => {
    expect(['en-GB', 'de-DE', 'zh-Hant-HK', 'en', 'xx-ZZ'].map(currencyFor)).toEqual(['GBP', 'EUR', 'HKD', 'USD', 'USD']);
  });
  it('accepts only real pages and currency codes', () => {
    expect(AppSettings.safeParse(NEW_ACCOUNT).success).toBe(true);
    expect(AppSettings.safeParse({ ...NEW_ACCOUNT, currency: 'usd' }).success).toBe(false);
    expect(AppSettings.safeParse({ ...NEW_ACCOUNT, pages: ['admin'] }).success).toBe(false);
  });
  it('shows every page until someone chooses', () => {
    expect(showsPage(APP_DEFAULTS, 'money')).toBe(true);
    expect(showsPage(NEW_ACCOUNT, 'money')).toBe(false);
  });
});

describe('the first Home', () => {
  const shown = (pages: PageId[] | null, plain = true) => defaultLayout({ pages, plain }).items.filter((i) => !i.hidden);
  const firstHome = WIDGETS.filter((w) => !('optional' in w));
  it('has every card but the optional ones for accounts that never chose', () => {
    expect(shown(null)).toHaveLength(firstHome.length);
  });
  it('has only cards of the chosen pages, and fills each row', () => {
    for (const pages of [['tasks', 'habits', 'calendar'], ['tasks'], ['money', 'health'], ['tasks', 'habits', 'calendar', 'reset', 'money', 'health', 'downtime']] as PageId[][]) {
      const taken = shown(pages).reduce((n, i) => n + i.span, 0);
      expect(taken % 12, pages.join()).toBe(0);
    }
    expect(shown(['tasks']).map((i) => i.id)).toEqual(['priorities']);
  });
  it('keeps the goals of an older account that turns a page off', () => {
    expect(shown(PAGE_IDS.filter((p) => p !== 'meals'), false)).toHaveLength(firstHome.length);
  });
  it('is never empty', () => expect(shown(['meals']).map((i) => i.id)).toEqual(['priorities']));
});
