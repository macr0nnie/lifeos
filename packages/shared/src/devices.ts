export interface Device { id: string; name: string; signedInAt: string; lastSeenAt: string; current: boolean }

const BROWSERS: [RegExp, string][] = [[/^LifeOS /, 'LifeOS app'], [/Edg(A|iOS)?\//, 'Edge'], [/OPR\//, 'Opera'], [/SamsungBrowser\//, 'Samsung Internet'], [/Firefox\/|FxiOS\//, 'Firefox'], [/Chrome\/|CriOS\//, 'Chrome'], [/Safari\//, 'Safari']];
const SYSTEMS: [RegExp, string][] = [[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/CrOS/, 'Chromebook'], [/Windows/, 'Windows'], [/Mac OS X|Macintosh/, 'Mac'], [/Linux/, 'Linux']];

/** "Chrome on Windows", from what the browser says about itself. */
export function deviceName(userAgent: string | null): string {
  const find = (list: [RegExp, string][]) => list.find(([re]) => re.test(userAgent ?? ''))?.[1];
  const browser = find(BROWSERS), system = find(SYSTEMS);
  return browser && system ? `${browser} on ${system}` : browser ?? system ?? 'Unknown device';
}
