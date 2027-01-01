const NAMES: Record<string, string> = { '-test': 'Test', '-dev': 'Dev' };

/** Which copy of LifeOS this is, from its name in Docker. Only the public server has a web address of its own. */
export function siteName({ SITE, SITE_ADDRESS }: Record<string, string | undefined>) {
  if (!SITE) return 'Dev'; // not running in Docker
  return NAMES[SITE.replace(/^lifeos/, '')] ?? (SITE_ADDRESS ? 'Friends' : 'Live');
}
