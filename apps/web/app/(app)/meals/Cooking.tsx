'use client';
import { useState } from 'react';
import { Check } from 'lucide-react';
import { splitList, type Recipe } from '@lifeos/shared';

/** The ingredients to put on the grocery list, and the steps to tick off while you cook. Ticks last until the recipe is closed. */
export function Cooking({ recipe: r, update, buy }: { recipe: Recipe; update: (body: Partial<Recipe>) => void; buy: (items: string[]) => void }) {
  const [skipped, setSkipped] = useState<string[]>([]);
  const [cooked, setCooked] = useState<string[]>([]);
  const wanted = r.ingredients.filter((line) => !skipped.includes(line));
  const flip = (line: string) => (list: string[]) => (list.includes(line) ? list.filter((x) => x !== line) : [...list, line]);
  return (
    <div className="details-cols">
      <div>
        <Lines label="Ingredients" lines={r.ingredients} placeholder="One per line" none={r.url ? 'None written down. They are in the original post.' : 'None yet.'}
          on={wanted} tick={(line) => setSkipped(flip(line))} save={(ingredients) => update({ ingredients })} />
        {r.ingredients.length > 0 && <button className="btn" disabled={!wanted.length} onClick={() => buy(wanted)}>{wanted.length === r.ingredients.length ? 'Add to grocery list' : `Add ${wanted.length} to grocery list`}</button>}
      </div>
      <div>
        <Lines label="Steps" lines={r.steps} ordered placeholder="One step per line" none={r.url ? <a href={r.url} target="_blank" rel="noreferrer noopener">Open the original for the steps</a> : 'No steps yet.'}
          on={cooked} tick={(line) => setCooked(flip(line))} save={(steps) => update({ steps })} />
        {cooked.length > 0 && <button className="btn g" onClick={() => setCooked([])}>Start again</button>}
      </div>
    </div>
  );
}

/** A list you tick, and edit as text with one line for each. */
function Lines({ label, lines, ordered, none, placeholder, on, tick, save }: { label: string; lines: string[]; ordered?: boolean; none: React.ReactNode; placeholder: string; on: string[]; tick: (line: string) => void; save: (lines: string[]) => void }) {
  const [editing, setEditing] = useState(false);
  const List = ordered ? 'ol' : 'ul';
  return (
    <>
      <span className="slot-head"><span className="lab">{label}</span>{!editing && <button className="btn g sm" aria-label={`Edit ${label.toLowerCase()}`} onClick={() => setEditing(true)}>Edit</button>}</span>
      {editing ? (
        <textarea className="field" aria-label={label} autoFocus rows={Math.max(4, lines.length + 1)} defaultValue={lines.join('\n')} placeholder={placeholder}
          onBlur={(e) => { const next = splitList(e.target.value, /\n/); setEditing(false); if (next.join('\n') !== lines.join('\n')) save(next); }} />
      ) : lines.length ? (
        <List className="recipe-lines" aria-label={label}>
          {lines.map((line, i) => (
            <li key={i}><button className="plain" aria-pressed={on.includes(line)} onClick={() => tick(line)}><span className="tick" aria-hidden>{on.includes(line) ? <Check size={13} strokeWidth={3} /> : ordered && i + 1}</span>{line}</button></li>
          ))}
        </List>
      ) : <span className="sub">{none}</span>}
    </>
  );
}
