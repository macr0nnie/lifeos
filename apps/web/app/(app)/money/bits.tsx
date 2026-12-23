import { Bus, Coffee, Dumbbell, Gift, HeartPulse, House, Plane, Receipt, Shirt, ShoppingBasket, Sparkles, Ticket, Wallet, type LucideIcon } from 'lucide-react';

const ICONS: [RegExp, LucideIcon][] = [
  [/grocer|food|market/i, ShoppingBasket], [/eat|cafe|coffee|restaurant|takeout|dining/i, Coffee], [/rent|home|house|mortgage/i, House], [/bill|utilit|phone|electric/i, Receipt],
  [/transport|bus|car|gas|train/i, Bus], [/fun|entertain|game|hobb/i, Ticket], [/health|medic|pharm/i, HeartPulse], [/beauty|care|hair/i, Sparkles],
  [/cloth|shop|style/i, Shirt], [/gift|present/i, Gift], [/gym|fitness|sport/i, Dumbbell], [/travel|trip|holiday|vacation/i, Plane],
];

/** An icon in the envelope's colour, picked from its name. */
export function EnvelopeIco({ name = '', color = 'overlay1' }: { name?: string; color?: string }) {
  const Icon = ICONS.find(([words]) => words.test(name))?.[1] ?? Wallet;
  return <Icon className="ico" size={16} aria-hidden style={{ color: `var(--${color})` }} />;
}

const COINS = [[27, 91], [41, 92], [55, 91], [34, 82], [48, 83], [41, 74]];

/** A glass jar, filled to its share of the goal. A new `drop` drops a coin in. */
export function Jar({ id, share, color, drop }: { id: string; share: number; color: string; drop?: number }) {
  const full = Math.max(0, Math.min(1, share));
  return (
    <svg className="jar" viewBox="0 0 82 106" aria-hidden style={{ color: `var(--${color})` }}>
      <clipPath id={`jar-${id}`}><path d="M15 16H67V22C72 25 75 29 75 35V90Q75 101 64 101H18Q7 101 7 90V35C7 29 10 25 15 22Z" /></clipPath>
      <g clipPath={`url(#jar-${id})`}>
        <rect width={82} height={106} className="jar-glass" />
        <rect className="jar-fill" y={24} width={82} height={82} style={{ transform: `translateY(${(1 - full) * 78}px)` }} />
        {COINS.slice(0, Math.ceil(full * COINS.length)).map(([x, y]) => <circle key={`${x} ${y}`} cx={x} cy={y} r={7} className="coin" />)}
        {!!drop && <circle key={drop} cx={41} cy={74} r={7} className="coin falling" />}
      </g>
      <path d="M15 16H67V22C72 25 75 29 75 35V90Q75 101 64 101H18Q7 101 7 90V35C7 29 10 25 15 22Z" fill="none" stroke="currentColor" strokeWidth={2.5} />
      <path d="M17 38V74" stroke="white" strokeWidth={4} strokeLinecap="round" opacity={0.35} />
      <rect x={10} y={4} width={62} height={12} rx={4} className="jar-lid" />
    </svg>
  );
}
