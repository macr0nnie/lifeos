'use client';
import { createContext, useContext, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { LayoutGrid } from 'lucide-react';
import { BREAKPOINTS, breakpointFor, currentLayout, normalizeLayout, pageLayout, type Breakpoint, type HomeLayout, type PageLayoutRow } from '@lifeos/shared';

export interface SavedLayout { layout: HomeLayout; version: number }
export type Layouts = Record<Breakpoint, SavedLayout>;

const onResize = (cb: () => void) => {
  window.addEventListener('resize', cb);
  return () => window.removeEventListener('resize', cb);
};
export const useBreakpoint = () => useSyncExternalStore(onResize, () => breakpointFor(window.innerWidth), () => null);

/** Customize is part of the address, so Back leaves it. */
export function useCustomizing() {
  const asked = useSearchParams().get('customize');
  const path = usePathname();
  const router = useRouter();
  return {
    customizing: BREAKPOINTS.find((b) => b === asked) ?? null,
    switchTo: (bp: Breakpoint) => router.replace(`${path}?customize=${bp}`),
    exit: () => router.replace(path),
  };
}

/** Goes in a page's header. */
export function CustomizeLink() {
  const bp = useBreakpoint();
  const path = usePathname();
  return <Link href={`${path}?customize=${bp}`} scroll={false} className="btn g i customize-link" aria-label="Customize" title="Customize"><LayoutGrid size={16} /></Link>;
}

const Context = createContext<readonly [PageLayoutRow[], (update: (rows: PageLayoutRow[]) => PageLayoutRow[]) => void]>([[], () => undefined]);

/** The layouts someone changed on the pages other than Home, loaded once for all of them. */
export function PageLayoutsProvider({ initial, children }: { initial: PageLayoutRow[]; children: React.ReactNode }) {
  const state = useState(initial);
  return <Context.Provider value={state}>{children}</Context.Provider>;
}

export function usePageLayouts(page: string) {
  const [rows, setRows] = useContext(Context);
  const layouts = useMemo(() => Object.fromEntries(BREAKPOINTS.map((b) => {
    const row = rows.find((r) => r.page === page && r.breakpoint === b);
    return [b, { layout: normalizeLayout(currentLayout(row?.layout) ?? pageLayout(page, b), page), version: row?.version ?? 0 }];
  })) as Layouts, [rows, page]);
  const setLayouts = (next: Layouts) => setRows((all) => [...all.filter((r) => r.page !== page), ...BREAKPOINTS.map((breakpoint) => ({ page, breakpoint, ...next[breakpoint] }))]);
  return [layouts, setLayouts] as const;
}
