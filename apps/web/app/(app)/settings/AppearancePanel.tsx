'use client';
import { useState, useSyncExternalStore } from 'react';
import { HabitsLookPicker } from './HabitsLookPicker';
import { APPEARANCE_DEFAULTS, APPEARANCE_KEY, FONTS, applyAppearance, parseAppearance, type Appearance } from '@/lib/appearance';

const CHANGE = 'lifeos-appearance-change';
function subscribe(listener: () => void) {
  window.addEventListener(CHANGE, listener);
  window.addEventListener('storage', listener);
  return () => { window.removeEventListener(CHANGE, listener); window.removeEventListener('storage', listener); };
}
function snapshot() { try { return localStorage.getItem(APPEARANCE_KEY); } catch { return null; } }

export function AppearancePanel() {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  const saved = parseAppearance(raw);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  function update(patch: Partial<Appearance>) {
    const next = { ...parseAppearance(snapshot()), ...patch };
    try {
      localStorage.setItem(APPEARANCE_KEY, JSON.stringify(next));
      applyAppearance(next);
      window.dispatchEvent(new Event(CHANGE));
      setError('');
      setNotice('Appearance saved on this browser.');
    } catch { setError('Your browser could not save this change. Allow site storage and try again.'); setNotice(''); }
  }

  return (
    <section id="appearance" aria-labelledby="appearance-heading">
      <div className="appearance-title"><div><h2 id="appearance-heading">Appearance</h2><p className="sub">Changes apply immediately and save in this browser.</p></div>
        <button className="btn" onClick={() => update(APPEARANCE_DEFAULTS)}>Reset appearance</button>
      </div>
      <div className="appearance-layout">
        <div className="card appearance-controls">
          <fieldset><legend>App font</legend><div className="font-options">
            {FONTS.map(([id, label, description]) => <label key={id} className="font-option" data-selected={saved.font === id || undefined} style={{ fontFamily: `var(--face-${id})` }}>
              <input type="radio" name="app-font" value={id} checked={saved.font === id} onChange={() => update({ font: id })} />
              <span><strong>{label}</strong><small>{description}</small></span><span className="font-sample" aria-hidden>Aa</span>
            </label>)}
          </div></fieldset>
          <div className="appearance-fields">
            <label className="field-row">Text size<select className="field" value={saved.size} onChange={(e) => update({ size: e.target.value as Appearance['size'] })}>
              <option value="small">Small · 13.5 px (original)</option><option value="default">Default · 14 px</option><option value="large">Large · 16 px</option>
            </select></label>
            <label className="field-row">Reading spacing<select className="field" value={saved.spacing} onChange={(e) => update({ spacing: e.target.value as Appearance['spacing'] })}>
              <option value="compact">Compact</option><option value="comfortable">Comfortable</option><option value="spacious">Spacious</option>
            </select></label>
            <label className="field-row">Card corners<select className="field" value={saved.corners} onChange={(e) => update({ corners: e.target.value as Appearance['corners'] })}>
              <option value="original">Original</option><option value="square">Square · 0 px</option><option value="soft">Soft · 8 px</option><option value="rounded">Rounded · 20 px</option>
            </select></label>
            <label className="field-row">Heading style<select className="field" value={saved.headings} onChange={(e) => update({ headings: e.target.value as Appearance['headings'] })}>
              <option value="match">Match app font</option><option value="journal">Journal · serif</option><option value="bold">Bold · strong titles</option>
            </select></label>
          </div>
          <label className="appearance-toggle"><input type="checkbox" checked={saved.homeBackground} onChange={(e) => update({ homeBackground: e.target.checked })} />
            <span><strong>Home card backgrounds</strong><small>Turn off for transparent cards. Borders and controls stay visible.</small></span>
          </label>
          <p className="sub">Numbers and code keep their monospaced font for clarity.</p>
          {error && <p className="err" role="alert">{error}</p>}<span className="sub" role="status">{notice}</span>
        </div>
        <aside className="appearance-preview" aria-label="Live appearance preview">
          <span className="lab">Live preview</span>
          <div className="home preview-home"><article className="card widget">
            <h2>A little progress, every day</h2><p>Your day, at your own pace. Make room for what matters.</p>
            <div className="preview-task"><span aria-hidden>✓</span><span>Plan something to look forward to</span></div>
            <div className="preview-stats"><span><b className="m">3 / 5</b><small>Habits today</small></span><span><b className="m">1,250</b><small>Weekly XP</small></span></div>
            <button type="button" className="btn p" disabled>Example button</button>
          </article></div>
          <p className="sub">Sample content · your Home cards use these same preferences.</p>
        </aside>
      </div>
      <HabitsLookPicker />
    </section>
  );
}
