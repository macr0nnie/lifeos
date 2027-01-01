'use client';
import { usePathname } from 'next/navigation';

// Columns of twelve and height of each block. On a phone narrow ones sit two in a row and the rest fill the width.
const SHAPES: Record<string, [columns: number, height: number][]> = {
  '/': [[12, 330], [7, 500], [5, 500], [3, 200], [3, 200], [3, 200], [3, 200]],
  '/tasks': [[12, 700]],
  '/calendar': [[12, 700]],
  '/money': [[3, 100], [3, 100], [3, 100], [3, 100], [12, 420]],
};
const OTHER: [number, number][] = [[12, 360], [6, 300], [6, 300]];

/** The outline of the page that is loading. */
export function Skeleton() {
  const path = usePathname();
  return (
    <div className="page skeleton" role="status">
      <span className="sr-only">Loading…</span>
      {path !== '/' && <i className="skeleton-title" />}
      <div className="skeleton-blocks">
        {(SHAPES[path] ?? OTHER).map(([columns, height], i) => <i key={i} data-narrow={columns === 3 || undefined} style={{ '--w': columns, height } as React.CSSProperties} />)}
      </div>
    </div>
  );
}
