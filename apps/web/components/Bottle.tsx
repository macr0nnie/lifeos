'use client';
import { useId, useState } from 'react';

/** The water bottle: it fills to `level` (0 to 1), the surface moves, and a drop falls in when water is added. */
export function Bottle({ level }: { level: number }) {
  const clip = useId();
  const [last, setLast] = useState({ level, drops: 0 });
  if (last.level !== level) setLast({ level, drops: level > last.level ? last.drops + 1 : last.drops });
  const full = Math.min(1, Math.max(0, level));
  return (
    <svg className="bottle" viewBox="0 0 64 136" aria-hidden>
      <defs><clipPath id={clip}><path d="M14 30H50V120a8 8 0 0 1-8 8H22a8 8 0 0 1-8-8Z" /></clipPath></defs>
      <path className="bottle-line" d="M40 2V20" strokeLinecap="round" />
      <rect className="bottle-lid" x="12" y="18" width="40" height="12" rx="3" />
      <g clipPath={`url(#${clip})`}>
        <g className="bottle-water" style={{ transform: `translateY(${128 - full * 92}px)` }}>
          {full > 0 && <path className="bottle-wave" d="M0 0Q9 -5 18 0T36 0T54 0T72 0T90 0T108 0V110H0Z" />}
        </g>
        {last.drops > 0 && <path key={last.drops} className="bottle-drop" d="M32 30c4 6 6 9 6 12a6 6 0 0 1-12 0c0-3 2-6 6-12Z" />}
      </g>
      <path className="bottle-line" d="M14 30H50V120a8 8 0 0 1-8 8H22a8 8 0 0 1-8-8Z" />
      <path className="bottle-line" d="M50 46h6a4 4 0 0 1 4 4v30a4 4 0 0 1-4 4h-6" />
      <path className="bottle-marks" d="M20 59h7M20 82h7M20 105h7" strokeLinecap="round" />
    </svg>
  );
}
