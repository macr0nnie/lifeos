'use client';
import { useState } from 'react';
import { ArrowLeft, ArrowRight, GripVertical, Minus, Plus, X } from 'lucide-react';
import { addWidget, BREAKPOINTS, MAX_WIDGETS, widgetOf, type Breakpoint, type HomeLayout } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { startDrag } from '@/lib/drag';
import { Gallery, Preview } from './Gallery';
import { WidgetGrid, type Layouts, type SavedLayout } from './HomeApp';
import { LIBRARY, viewOf, type Home } from './Widgets';
import { Toast } from '@/components/Toast';
import { TabPill } from '@/components/TabPill';

const LABEL: Record<Breakpoint, string> = { desktop: 'Desktop', tablet: 'Tablet', phone: 'Phone' };
const PREVIEW_WIDTH: Record<Breakpoint, number | undefined> = { desktop: undefined, tablet: 760, phone: 400 };

interface Props {
  home: Home;
  bp: Breakpoint;
  layouts: Layouts;
  notice: string;
  setNotice: (s: string) => void;
  onSwitch: (bp: Breakpoint) => void;
  onSaved: (l: Layouts) => void;
  onExit: () => void;
}

// Edits stay local per screen size until "Save layout"; Cancel drops them.
export function Customize({ home, bp, layouts, notice, setNotice, onSwitch, onSaved, onExit }: Props) {
  const [drafts, setDrafts] = useState(() => ({ desktop: layouts.desktop.layout, tablet: layouts.tablet.layout, phone: layouts.phone.layout }));
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const draft = drafts[bp];
  const setItems = (items: HomeLayout['items']) => setDrafts((d) => ({ ...d, [bp]: { ...d[bp], items } }));
  const title = (id: string) => [widgetOf(id)?.title ?? id, id.split(':')[1]].filter(Boolean).join(' ');

  function move(index: number, by: -1 | 1) {
    const visible = draft.items.map((it, i) => (it.hidden ? -1 : i)).filter((i) => i >= 0);
    const target = visible[visible.indexOf(index) + by];
    if (target === undefined) return;
    const items = [...draft.items];
    [items[index], items[target]] = [items[target]!, items[index]!];
    setItems(items);
    setNotice(`${title(items[target]!.id)} moved to place ${visible.indexOf(index) + by + 1} of ${visible.length}`);
  }
  // Dropped on another widget: take its place.
  function dropOn(id: string, target: HTMLElement | null) {
    const to = draft.items.findIndex((i) => i.id === target?.dataset.widget);
    const from = draft.items.findIndex((i) => i.id === id);
    if (to < 0 || to === from) return;
    const items = [...draft.items];
    items.splice(to, 0, items.splice(from, 1)[0]!);
    setItems(items);
    const visible = items.filter((i) => !i.hidden);
    setNotice(`${title(id)} moved to place ${visible.findIndex((i) => i.id === id) + 1} of ${visible.length}`);
  }
  const patch = (index: number, change: Partial<HomeLayout['items'][number]>) => setItems(draft.items.map((it, i) => (i === index ? { ...it, ...change } : it)));

  // A copy goes away; the widget itself only hides, so it keeps its place and width.
  const remove = (id: string) => {
    setItems(id.includes(':') ? draft.items.filter((i) => i.id !== id) : draft.items.map((i) => (i.id === id ? { ...i, hidden: true } : i)));
    setNotice(`${title(id)} removed`);
  };

  async function save() {
    setSaving(true);
    const next: Layouts = { ...layouts };
    try {
      for (const b of BREAKPOINTS) {
        if (drafts[b] === layouts[b].layout) continue;
        next[b] = await api<SavedLayout>(`/home/layout?breakpoint=${b}`, { method: 'PUT', body: { layout: drafts[b], baseVersion: layouts[b].version } });
      }
      onSaved(next);
      onExit();
    } catch (e) {
      const current = (e as { details?: SavedLayout }).details;
      const b = BREAKPOINTS.find((x) => drafts[x] !== next[x].layout)!;
      if (current?.layout) {
        next[b] = current;
        setDrafts((d) => ({ ...d, [b]: current.layout }));
      }
      onSaved(next);
      setNotice(e instanceof Error ? e.message : 'That did not save');
    } finally {
      setSaving(false);
    }
  }

  async function reset() {
    if (!window.confirm(`Reset the ${LABEL[bp]} layout to the default? Your saved ${LABEL[bp]} layout is replaced.`)) return;
    try {
      await api(`/home/layout?breakpoint=${bp}`, { method: 'DELETE' });
      const fresh = await api<SavedLayout>(`/home/layout?breakpoint=${bp}`);
      onSaved({ ...layouts, [bp]: fresh });
      setDrafts((d) => ({ ...d, [bp]: fresh.layout }));
      setNotice(`${LABEL[bp]} layout is back to the default`);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'That did not reset');
    }
  }

  return (
    <div className="page home">
      <div className="custom-bar">
        <b style={{ flex: 1, fontSize: 16 }}>Customizing Home</b>
        <div role="tablist" aria-label="Layout for" className="pills"><TabPill />
          {BREAKPOINTS.map((b) => <button key={b} role="tab" aria-selected={b === bp} className="pill" onClick={() => onSwitch(b)}>{LABEL[b]}</button>)}
        </div>
        <button className="btn" aria-expanded={adding} onClick={() => setAdding(!adding)}><Plus size={15} /> Add widget</button>
        <button className="btn g" onClick={() => void reset()}>Reset to default</button>
        <button className="btn" onClick={onExit}>Cancel</button>
        <button className="btn p" disabled={saving} onClick={() => void save()}>Save layout</button>
      </div>
      <p className="sub" style={{ margin: 0 }}>Each screen size keeps its own layout. Drag widgets to move them (or use the arrows), change their width or style, or remove them. Widths are twelfths of a row, and a widget grows when its row would end in a gap.</p>

      {adding && (
        <Gallery home={home} items={draft.items} onClose={() => setAdding(false)} onAdd={(id, style) => {
          const { items, added } = addWidget(draft.items, id, style);
          if (items.length > MAX_WIDGETS) return setNotice(`Home holds up to ${MAX_WIDGETS} widgets. Remove a copy to add another.`);
          setItems(items);
          const visible = items.filter((i) => !i.hidden);
          setNotice(`${title(added)} added in place ${visible.findIndex((i) => i.id === added) + 1} of ${visible.length}`);
        }} />
      )}

      <div style={{ maxWidth: PREVIEW_WIDTH[bp], width: '100%' }}>
        <WidgetGrid layout={draft} render={(item) => {
          const { id } = item;
          const index = draft.items.indexOf(item);
          const def = widgetOf(id);
          const View = viewOf(item);
          if (!def || !View) return null;
          const { styles } = LIBRARY[def.id];
          return (
            <section className="card edit-card" aria-label={title(id)} onPointerDown={(e) => startDrag(e, { zone: '[data-widget]', onDrop: (t) => dropOn(id, t) })}>
              <div className="w-head">
                <GripVertical size={15} aria-hidden className="sub" />
                <h2 style={{ flex: 1 }}>{title(id)}</h2>
                <button className="btn g i" aria-label={`Move ${title(id)} earlier`} onClick={() => move(index, -1)}><ArrowLeft size={15} /></button>
                <button className="btn g i" aria-label={`Move ${title(id)} later`} onClick={() => move(index, 1)}><ArrowRight size={15} /></button>
                <button className="btn g i" aria-label={`Remove ${title(id)}`} onClick={() => remove(id)}><X size={15} /></button>
              </div>
              {bp === 'phone' ? <span className="sub" style={{ fontSize: 12 }}>Full width on a phone</span> : (
                <div role="group" aria-label={`Width of ${title(id)}`} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button className="btn sm icon" aria-label="Narrower" disabled={item.span <= def.minSpan} onClick={() => patch(index, { span: item.span - 1 })}><Minus size={14} /></button>
                  <span className="m" style={{ fontSize: 12 }}>{item.span} of 12</span>
                  <button className="btn sm icon" aria-label="Wider" disabled={item.span >= def.maxSpan} onClick={() => patch(index, { span: item.span + 1 })}><Plus size={14} /></button>
                </div>
              )}
              {styles.length > 1 && (
                <label className="edit-style" onPointerDown={(e) => e.stopPropagation()}>Style
                  <select className="field" aria-label={`Style of ${title(id)}`} value={styles.find((x) => x.id === item.style)?.id ?? styles[0].id} onChange={(e) => patch(index, { style: e.target.value })}>
                    {styles.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                </label>
              )}
              <Preview home={home} View={View} />
            </section>
          );
        }} />
      </div>

      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
