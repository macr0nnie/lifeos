import { useState } from 'react';
import { Bus, Coffee, Dumbbell, Gift, HeartPulse, House, Plane, Receipt, Shirt, ShoppingBasket, Sparkles, Ticket, Wallet, type LucideIcon } from 'lucide-react';
import { COLORS } from './types';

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

/** Colours to pick from in a form; the form reads the choice as `color`. */
export function ColorField({ value }: { value: string }) {
  const [color, setColor] = useState(value);
  return (
    <div className="pills color-field" role="group" aria-label="Colour">
      <input type="hidden" name="color" value={color} />
      {COLORS.map((c) => <button key={c} type="button" className="pill" aria-pressed={c === color} onClick={() => setColor(c)}><i className="dot" style={{ background: `var(--${c})` }} />{c[0]!.toUpperCase() + c.slice(1)}</button>)}
    </div>
  );
}
