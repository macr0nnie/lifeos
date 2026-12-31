import { canonicalTheme, colors, FLAVORS, type Flavor } from '@lifeos/ui';

export type ThemePreference = Flavor | 'system';
export const THEME_KEY = 'lifeos-theme';

export function parseTheme(value: string | null): ThemePreference {
  const flavor = FLAVORS.find(f => f === value);
  return flavor ? canonicalTheme(flavor) : 'system';
}

export function resolveTheme(preference: ThemePreference, light: boolean): Flavor {
  return preference === 'system' ? (light ? 'latte' : 'mocha') : canonicalTheme(preference);
}

const query = '(prefers-color-scheme: light)';
const listeners = new Set<() => void>();
let memory: ThemePreference | undefined;
let media: MediaQueryList | undefined;

export function getThemePreference(): ThemePreference {
  if (memory !== undefined) return memory;
  try { return parseTheme(localStorage.getItem(THEME_KEY)); } catch { return 'system'; }
}

const apply = () => {
  const flavor=resolveTheme(getThemePreference(),matchMedia(query).matches);
  document.documentElement.dataset.theme=flavor;
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach(meta=>{ meta.content=colors(flavor).base!; });
  listeners.forEach(fn => fn());
};
const onStorage = (event: StorageEvent) => {
  if (event.key === THEME_KEY || event.key === null) {
    memory = undefined;
    apply();
  }
};

export function subscribeTheme(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    media = matchMedia(query);
    media.addEventListener('change', apply);
    window.addEventListener('storage', onStorage);
    apply();
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      media?.removeEventListener('change', apply);
      media = undefined;
      window.removeEventListener('storage', onStorage);
    }
  };
}

export function setThemePreference(preference: ThemePreference) {
  try {
    if (preference === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, canonicalTheme(preference));
    memory = undefined;
  } catch {
    memory = preference === 'system' ? preference : canonicalTheme(preference);
  }
  apply();
}
