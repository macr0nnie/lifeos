'use client';
import { useState } from 'react';
import { LayoutGrid, ListChecks, ListTodo, PanelsTopLeft } from 'lucide-react';
import { habitsLook, LOOKS, showsPage, type HabitsLook } from '@lifeos/shared';
import { useAppSettings } from '@/lib/app-settings';

const ABOUT = {
  tiles: { icon: LayoutGrid, label: 'Tiles', hint: 'Colour rises as you go' },
  list: { icon: ListChecks, label: 'Check-in list', hint: 'What you tick next to what you count' },
  week: { icon: ListTodo, label: 'List and week', hint: 'Today beside a chart of the week' },
  cards: { icon: PanelsTopLeft, label: 'Cards', hint: 'A ring for today and a card per habit' },
} satisfies Record<HabitsLook, unknown>;

export function HabitsLookPicker() {
  const { app, save } = useAppSettings();
  // Shown at once; a failed save goes back to what the server has.
  const [picked, setPicked] = useState<HabitsLook | null>(null);
  const [error, setError] = useState('');
  const look = picked ?? habitsLook(app);
  const pick = async (habits: HabitsLook) => {
    setPicked(habits);
    setError('');
    try { await save({ looks: { habits } }); } catch (e) { setPicked(null); setError((e as Error).message); }
  };

  return showsPage(app, 'habits') && (
    <div className="card habits-look">
      <fieldset><legend>Habits page</legend><div className="font-options">
        {LOOKS.habits.map((id) => {
          const { icon: Icon, label, hint } = ABOUT[id];
          return (
            <label key={id} className="font-option" data-selected={look === id || undefined}>
              <input type="radio" name="habits-look" value={id} checked={look === id} onChange={() => void pick(id)} />
              <span><strong>{label}</strong><small>{hint}</small></span><Icon className="font-sample" size={24} aria-hidden />
            </label>
          );
        })}
      </div></fieldset>
      <p className="sub">Saved to your account, so it is the same on every device.</p>
      {error && <p className="err" role="alert">{error}</p>}
    </div>
  );
}
