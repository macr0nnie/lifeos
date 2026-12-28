'use client';
import { clockHour, type CalendarSettings } from '@lifeos/shared';

const hours = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => [from + i, clockHour(from + i)] as const);

function Choice<T extends string | number>({ label, value, options, onPick }: { label: string; value: T; options: readonly (readonly [T, string])[]; onPick: (value: T) => void }) {
  return (
    <label className="field-row">{label}
      <select className="field" value={value} onChange={(e) => onPick(options[e.target.selectedIndex]![0])}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );
}

export function Settings({ settings: s, onSave }: { settings: CalendarSettings; onSave: (patch: Partial<CalendarSettings>) => void }) {
  return (
    <>
      <span className="lab">Calendar settings</span>
      <div className="cal-settings">
        <Choice label="Day starts at" value={s.dayStart} options={hours(0, s.dayEnd - 4)} onPick={(dayStart) => onSave({ dayStart })} />
        <Choice label="Day ends at" value={s.dayEnd} options={hours(s.dayStart + 4, 24)} onPick={(dayEnd) => onSave({ dayEnd })} />
        <Choice label="Week starts on" value={s.weekStart} options={[[0, 'Monday'], [6, 'Sunday']]} onPick={(weekStart) => onSave({ weekStart })} />
        <Choice label="Opens in" value={s.view} options={[['week', 'Week'], ['month', 'Month'], ['agenda', 'Agenda']]} onPick={(view) => onSave({ view })} />
        <Choice label="New events last" value={s.eventMinutes} options={[[15, '15 minutes'], [30, '30 minutes'], [45, '45 minutes'], [60, '1 hour'], [90, '1½ hours'], [120, '2 hours']]} onPick={(eventMinutes) => onSave({ eventMinutes })} />
        <Choice label="Gap after events" value={s.gap} options={[[0, 'None'], [15, '15 minutes'], [30, '30 minutes'], [45, '45 minutes'], [60, '1 hour']]} onPick={(gap) => onSave({ gap })} />
      </div>
      <span className="sub" style={{ fontSize: 12 }}>Changes save by themselves. The day hours also set Home’s timeline and the Tasks day. Earlier and later events still show: above the hours here, and Home’s timeline grows to fit them. Habits and Reset keep counting weeks from Monday.</span>
    </>
  );
}
