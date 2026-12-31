'use client';
import { useEffect, useId, useRef, useSyncExternalStore, type KeyboardEvent } from 'react';
import { Check, Palette } from 'lucide-react';
import { SELECTABLE_FLAVORS, THEME_DETAILS } from '@lifeos/ui';
import { getThemePreference, setThemePreference, subscribeTheme, type ThemePreference } from '@/lib/theme';
import styles from './ThemePicker.module.css';

const options: {id:ThemePreference;label:string;hint:string;family:string}[] = [
  {id:'system', label:'System', hint:'Match your device',family:'System'},
  ...SELECTABLE_FLAVORS.map(id=>({id,...THEME_DETAILS[id]})),
];
const serverPreference = (): ThemePreference => 'system';

function Swatch({ preference }: { preference: ThemePreference }) {
  const flavors = preference === 'system' ? ['latte', 'mocha'] : [preference];
  return <span className={styles.swatch} aria-hidden="true">{flavors.map(flavor => (
    <span key={flavor} className={styles.chip} data-theme={flavor}><i/><i/><i/></span>
  ))}</span>;
}

export function ThemePicker({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const theme = useSyncExternalStore(subscribeTheme, getThemePreference, serverPreference);
  const chosen = options.find(option => option.id === theme) ?? options[0]!;
  const dialogId = useId();
  const headingId = useId();
  const picker = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const inputs = useRef<(HTMLButtonElement | null)[]>([]);

  const close = (restoreFocus: boolean) => {
    onOpenChange(false);
    if (restoreFocus) trigger.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    inputs.current[options.findIndex(o => o.id === getThemePreference())]?.focus();
    const outside = (event: PointerEvent) => {
      if (!picker.current?.contains(event.target as Node)) onOpenChange(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open, onOpenChange]);

  function keys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    const current = inputs.current.findIndex(input => input === document.activeElement);
    if (current < 0) return;
    const next =
      event.key === 'ArrowDown' || event.key === 'ArrowRight' ? (current + 1) % options.length :
      event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? (current + options.length - 1) % options.length :
      event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault();
    setThemePreference(options[next]!.id);
    inputs.current[next]?.focus();
  }

  return (
    <div className={styles.picker} ref={picker} onKeyDown={keys}
      onBlur={event => { if (open && event.relatedTarget && !picker.current?.contains(event.relatedTarget)) close(false); }}>
      <button type="button" className={styles.trigger} ref={trigger} aria-label={`Change theme: ${chosen.label}`}
        aria-expanded={open} aria-haspopup="dialog" aria-controls={open ? dialogId : undefined}
        title={`Change theme: ${chosen.label}`} onClick={() => onOpenChange(!open)}>
        <Palette size={18} aria-hidden />
      </button>
      {open && <div className={styles.popover} id={dialogId} role="dialog" aria-labelledby={headingId}>
        <header className={styles.header}><h2 id={headingId}>Appearance</h2><span className="sub">Choose your theme</span></header>
        <div role="radiogroup" aria-label="Theme" className={styles.options}>
          {options.map((option,i)=><div key={option.id} className={styles.optionRow}>
            {i>0&&options[i-1]?.family!==option.family&&<div className={styles.familyLabel} aria-hidden="true">{option.family}</div>}
            <button ref={node => { inputs.current[i] = node; }}
            type="button" role="radio" aria-checked={theme === option.id} aria-label={option.label}
            tabIndex={theme === option.id ? 0 : -1} className={styles.option}
            onClick={() => { setThemePreference(option.id); close(true); }}>
            <Swatch preference={option.id}/>
            <span className={styles.label}><b>{option.label}</b><small>{option.hint}</small></span>
            {theme === option.id && <Check className={styles.check} size={16} aria-hidden/>}
          </button></div>)}
        </div>
        <p className="sub">Saved on this device.</p>
      </div>}
    </div>
  );
}
