import { describe, expect, it } from 'vitest';
import { blackFriday, failureBackoffDays, fetchableUrl, isBlockedIp, priceInsight, robotsAllows, saleDates, type PriceContext, type PricePoint } from './index';

describe('sale events', () => {
  it('puts Black Friday the day after the fourth Thursday of November', () => {
    expect(blackFriday(2026)).toEqual({ startsOn: '2026-11-27', endsOn: '2026-11-30' });
    expect(blackFriday(2025).startsOn).toBe('2025-11-28');
    expect(blackFriday(2024).startsOn).toBe('2024-11-29');
    expect(blackFriday(2027).startsOn).toBe('2027-11-26');
    expect(saleDates({ startsOn: null, endsOn: null, recurrence: 'black_friday' }, '2026-12-16').startsOn).toBe('2027-11-26');
  });
});

describe('price insights', () => {
  const now = new Date('2026-12-16T12:00:00Z');
  const point = (daysAgo: number, priceCents: number): PricePoint => ({ checkedAt: new Date(now.getTime() - daysAgo * 86_400_000).toISOString(), priceCents, currency: 'USD', source: 'auto' });
  const base: PriceContext = { priceCents: 15900, currency: 'USD', targetCents: null, store: 'shop.example', history: [], sales: [], today: '2026-12-16', now, goalHaveCents: null, budgetLeftCents: null, lastAlertAt: null };

  it('fires target, lowest, drop and sales, highest value first', () => {
    expect(priceInsight({ ...base, targetCents: 16000 })).toEqual({ rule: 'target_reached', message: '$159 is at or under your target of $160.' });
    const history = [point(40, 18000), point(25, 18100), point(20, 18200), point(10, 18000), point(5, 17900), point(1, 18100)];
    expect(priceInsight({ ...base, history })?.rule).toBe('lowest_90d');
    expect(priceInsight({ ...base, history, targetCents: 16000 })?.rule).toBe('target_reached');
    expect(priceInsight({ ...base, history: history.slice(1).concat(point(0.5, 15000)) })).toEqual({ rule: 'price_drop', message: '12% below its 30-day median of $180.50.' });
    const sale = { id: 's', name: 'Winter sale', startsOn: '2026-12-16', endsOn: '2026-12-20', stores: ['shop.example'], recurrence: null };
    expect(priceInsight({ ...base, sales: [sale] })).toEqual({ rule: 'sale_started', message: 'Winter sale starts today at shop.example.' });
    expect(priceInsight({ ...base, sales: [{ ...sale, stores: ['other.example'] }] })).toBeNull();
    expect(priceInsight({ ...base, sales: [{ ...sale, startsOn: '2026-12-25' }] })).toEqual({ rule: 'wait_for_sale', message: 'Winter sale starts in 9 days; it may be worth waiting.' });
    expect(priceInsight({ ...base, goalHaveCents: 16000 })?.rule).toBe('affordable_now');
    expect(priceInsight({ ...base, goalHaveCents: 16000, sales: [{ ...sale, startsOn: '2026-12-25' }] })?.rule).toBe('affordable_now');
  });

  it('needs enough history, compares one currency, and throttles to one alert per 3 days', () => {
    expect(priceInsight({ ...base, history: [point(3, 20000), point(2, 20000), point(1, 20000), point(0.5, 20000)] })).toBeNull();
    expect(priceInsight({ ...base, history: [point(10, 20000), point(5, 20000)] })).toBeNull();
    expect(priceInsight({ ...base, history: [40, 30, 20, 10, 5].map((d) => ({ ...point(d, 9000), currency: 'GBP' })) })).toBeNull();
    expect(priceInsight({ ...base, targetCents: 16000, lastAlertAt: new Date(now.getTime() - 2 * 86_400_000).toISOString() })).toBeNull();
    expect(priceInsight({ ...base, targetCents: 16000, lastAlertAt: new Date(now.getTime() - 4 * 86_400_000).toISOString() })?.rule).toBe('target_reached');
    expect([1, 2, 3, 4, 5].map(failureBackoffDays)).toEqual([1, 2, 4, 8, 8]);
  });
});

describe('fetch safety', () => {
  it('refuses private, loopback, link-local, CGNAT and metadata addresses', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.10', '169.254.169.254', '100.64.0.1', '100.100.100.100', '0.0.0.0', '::1', '::', 'fe80::1', 'fd00::1', 'fd7a:115c:a1e0::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::7f00:1', '::127.0.0.1', '224.0.0.1', 'nonsense']) {
      expect(isBlockedIp(ip), ip).toBe(true);
    }
    for (const ip of ['93.184.216.34', '8.8.8.8', '2606:4700::1111', '172.32.0.1', '100.128.0.1']) expect(isBlockedIp(ip), ip).toBe(false);
  });

  it('only fetches http(s) links on default ports without credentials', () => {
    expect(fetchableUrl('https://shop.example/p/1')?.hostname).toBe('shop.example');
    for (const u of ['file:///etc/passwd', 'ftp://x.example', 'https://x.example:8443/', 'http://user:pw@x.example/', 'gopher://x', 'not a url']) expect(fetchableUrl(u), u).toBeNull();
  });

  it('reads robots.txt rules for our agent', () => {
    const robots = 'User-agent: *\nDisallow: /cart\nAllow: /cart/public\n\nUser-agent: LifeOS-PriceCheck\nDisallow: /private\n';
    expect(robotsAllows(robots, 'LifeOS-PriceCheck/1.0', '/cart')).toBe(true);
    expect(robotsAllows(robots, 'LifeOS-PriceCheck/1.0', '/private/x')).toBe(false);
    expect(robotsAllows(robots, 'OtherBot', '/cart/x')).toBe(false);
    expect(robotsAllows(robots, 'OtherBot', '/cart/public/x')).toBe(true);
    expect(robotsAllows('User-agent: *\nDisallow: /*.json$', 'OtherBot', '/p/1.json')).toBe(false);
    expect(robotsAllows('', 'OtherBot', '/anything')).toBe(true);
  });
});
