'use client';
import { useId, useState } from 'react';
import { matchProjects, projectTag, type Project } from '@lifeos/shared';

const SHOWN = 8;

/** Project suggestions while a #word is being typed. Spread `inputProps` on the field and show `picks` near it; `picks` is null when there is nothing to suggest. */
export function useProjectPicks(text: string, setText: (text: string) => void, projects: Project[]) {
  const id = useId();
  const [caret, setCaret] = useState<number | null>(null); // null while closed
  const [at, setAt] = useState(0);
  const word = caret === null ? undefined : text.slice(0, caret).match(/(?:^|\s)#([\p{L}\p{M}\p{N}_-]*)$/u)?.[1];
  const options = word === undefined ? [] : matchProjects(projects.filter((p) => !p.archivedAt), word).slice(0, SHOWN);
  const active = Math.min(at, options.length - 1);

  function pick(p: Project) {
    const before = `${text.slice(0, caret! - word!.length)}${projectTag(p.name)} `;
    setText(before + text.slice(caret!).trimStart());
    setCaret(null);
    requestAnimationFrame(() => (document.getElementById(id) as HTMLInputElement | null)?.setSelectionRange(before.length, before.length));
  }

  const inputProps = {
    id, value: text, role: 'combobox', autoComplete: 'off', 'aria-autocomplete': 'list' as const, 'aria-expanded': options.length > 0, 'aria-controls': `${id}-list`,
    'aria-activedescendant': options.length ? `${id}-${active}` : undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => { setText(e.target.value); setCaret(e.target.selectionStart); setAt(0); },
    onBlur: () => setCaret(null),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (!options.length || e.nativeEvent.isComposing) return;
      const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (by) setAt((active + by + options.length) % options.length);
      else if (e.key === 'Escape') setCaret(null);
      // A name typed in full needs no picking, so Enter adds the task.
      else if (e.key === 'Tab' || (e.key === 'Enter' && !(active === 0 && projectTag(options[0]!.name).toLowerCase() === projectTag(word!).toLowerCase()))) pick(options[active]!);
      else return;
      e.preventDefault();
      e.stopPropagation();
    },
  };
  const picks = options.length > 0 && (
    <div id={`${id}-list`} className="picks" role="listbox" aria-label="Projects">
      {options.map((p, n) => (
        // mousedown would take the focus out of the field before the click lands
        <button key={p.id} id={`${id}-${n}`} type="button" role="option" tabIndex={-1} aria-selected={n === active} className="pill" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)}>
          <i className="dot" style={{ background: `var(--${p.color})` }} />{p.name}
        </button>
      ))}
    </div>
  );
  return { inputProps, picks };
}
