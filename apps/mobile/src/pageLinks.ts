/** Only the paired LifeOS address opens inside the app; other web, mail and phone links go to the phone's own apps. */
export function whereToOpen(url: string, origin: string): 'here' | 'outside' | 'nowhere' {
  try {
    const u = new URL(url);
    if (u.origin === origin) return 'here';
    return ['https:', 'http:', 'mailto:', 'tel:'].includes(u.protocol) ? 'outside' : 'nowhere';
  } catch { return 'nowhere'; }
}
