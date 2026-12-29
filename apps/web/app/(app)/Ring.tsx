/** A ring that fills to `part` (0 to 1). */
export function Ring({ part, color, size, children }: { part: number; color: string; size: number; children?: React.ReactNode }) {
  return (
    <svg className="ring" width={size} height={size} viewBox="0 0 36 36" aria-hidden>
      <circle cx="18" cy="18" r="15" fill="none" stroke="var(--surface1)" strokeWidth="4" />
      <circle className="ring-fill" cx="18" cy="18" r="15" fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(94.2 * part).toFixed(1)} 94.2`} opacity={part ? 1 : 0} transform="rotate(-90 18 18)" />
      {children}
    </svg>
  );
}
