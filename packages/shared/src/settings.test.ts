import { describe, expect, it } from 'vitest';
import { defaultLayout, spanAt } from './home';
import { AppSettings, APP_DEFAULTS, currencyFor, NEW_ACCOUNT, showsPage } from './settings';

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
  const shown = (pages: string[] | null) => defaultLayout(pages).items.filter((i) => !i.hidden);
  it('has every card for accounts that never chose', () => {
    expect(shown(null)).toHaveLength(defaultLayout().items.length);
  });
  it('has only cards of the chosen pages, and fills each row', () => {
    for (const pages of [['tasks', 'habits', 'calendar'], ['tasks'], ['money', 'health'], ['tasks', 'habits', 'calendar', 'reset', 'money', 'health', 'downtime']]) {
      let row = 0;
      for (const i of shown(pages)) { if (row + spanAt(i.span, 'desktop') > 12) row = 0; row += spanAt(i.span, 'desktop'); }
      expect(row, pages.join()).toBe(12);
    }
    expect(shown(['tasks']).map((i) => i.id)).toEqual(['priorities']);
  });
  it('is never empty', () => expect(shown(['meals']).map((i) => i.id)).toEqual(['priorities']));
});
