import { useId } from 'react';
import { Banknote, Brain, Compass, Dumbbell, Palette, Target } from 'lucide-react';
import { ATTRIBUTES, LEVEL_XP, xpLevel, type Attribute } from '@lifeos/shared';
import type { Home, Widget } from './Widgets';

const LOOK: Record<Attribute, { color: string; icon: typeof Target; from: string }> = {
  vitality: { color: 'green', icon: Dumbbell, from: 'Workouts and habits' },
  discipline: { color: 'peach', icon: Target, from: 'Tasks and habits' },
  intelligence: { color: 'blue', icon: Brain, from: 'Study days and habits' },
  creativity: { color: 'mauve', icon: Palette, from: 'Published content and habits' },
  financial: { color: 'yellow', icon: Banknote, from: 'Money saved and habits' },
  exploration: { color: 'pink', icon: Compass, from: 'New recipes and habits' },
};

export function Xp({ home }: { home: Home }) {
  const heading = useId();
  return (
    <section className="card widget" aria-labelledby={heading}>
      <h2 id={heading} className="sr-only">XP</h2>
      {!home.xp && <div className="empty">Couldn&apos;t load XP. Reload to try again.</div>}
      {home.xp && (
        <ul className="xp-strip">
          {ATTRIBUTES.map((a) => {
            const { color, icon: Icon, from } = LOOK[a];
            const { level, into } = xpLevel(home.xp!.categories[a]);
            return (
              <li key={a} title={`${into} of ${LEVEL_XP} XP to the next level. From: ${from}`} style={{ '--c': `var(--${color})` } as React.CSSProperties}>
                <Icon size={16} aria-hidden /><b>{a}</b><span className="sub">level {level}</span>
                <span className="goal-bar" role="img" aria-label={`${into} of ${LEVEL_XP} XP`}><i style={{ width: `${(into / LEVEL_XP) * 100}%` }} /></span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export const xp: Widget = { topic: 'Goals', about: 'Your level in each of the six categories', styles: [{ id: 'bars', name: 'Bars', View: Xp }] };
