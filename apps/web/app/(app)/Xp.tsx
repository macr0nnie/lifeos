import { Banknote, Brain, Compass, Dumbbell, Palette, Star, Target } from 'lucide-react';
import { ATTRIBUTES, LEVEL_XP, xpLevel, type Attribute } from '@lifeos/shared';
import type { Home } from './Widgets';

const LOOK: Record<Attribute, { color: string; icon: typeof Star; from: string }> = {
  vitality: { color: 'green', icon: Dumbbell, from: 'Workouts and habits' },
  discipline: { color: 'peach', icon: Target, from: 'Tasks and habits' },
  intelligence: { color: 'blue', icon: Brain, from: 'Study days and habits' },
  creativity: { color: 'mauve', icon: Palette, from: 'Published content and habits' },
  financial: { color: 'yellow', icon: Banknote, from: 'Money saved and habits' },
  exploration: { color: 'sky', icon: Compass, from: 'New recipes and habits' },
};

export function Xp({ home }: { home: Home }) {
  return (
    <section className="card widget" aria-labelledby="h-xp">
      <div className="w-head">
        <span className="w-icon" aria-hidden style={{ color: 'var(--yellow)', background: 'color-mix(in srgb, var(--yellow) 16%, var(--base))' }}><Star size={15} /></span>
        <h2 id="h-xp">XP</h2>
        <span className="sub">{home.xp ? `+${home.xp.today} today` : ''}</span>
      </div>
      {!home.xp && <div className="empty">Couldn&apos;t load XP. Reload to try again.</div>}
      {home.xp && (
        <ul className="xp-list">
          {ATTRIBUTES.map((a) => {
            const { color, icon: Icon, from } = LOOK[a];
            const { level, into } = xpLevel(home.xp!.categories[a]);
            return (
              <li key={a} title={`From: ${from}`}>
                <Icon size={15} aria-hidden style={{ color: `var(--${color})` }} />
                <b>{a}</b>
                <span className="sub">Level {level}</span>
                <span className="m sub">{into} / {LEVEL_XP}</span>
                <span className="bar" aria-hidden><i style={{ width: `${(into / LEVEL_XP) * 100}%`, background: `var(--${color})` }} /></span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
