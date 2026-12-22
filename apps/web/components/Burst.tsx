const DOTS = Array.from({ length: 10 }, (_, i) => ({ '--dx': `${Math.round(Math.cos(i * Math.PI / 5) * 34)}px`, '--dy': `${Math.round(Math.sin(i * Math.PI / 5) * 34)}px` }));

/** A small burst of dots; give it a new key to play it again. */
export const Burst = ({ color }: { color: string }) => (
  <span className="burst" aria-hidden>{DOTS.map((d, i) => <i key={i} style={{ ...d, background: color } as React.CSSProperties} />)}</span>
);
