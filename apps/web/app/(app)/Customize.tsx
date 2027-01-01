'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, GripVertical, Minus, PanelRight, Plus, SlidersHorizontal, X } from 'lucide-react';
import {
  addWidget, BREAKPOINTS, laptopSpan, MAX_WIDGETS, placeWidget, resizeWidget, widgetOf, type Breakpoint, type HomeLayout, type WidgetId,
} from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { startDrag } from '@/lib/drag';
import { useWide } from '@/lib/phone';
import { Edge } from './Edge';
import { Gallery, Preview } from './Gallery';
import { WidgetGrid, type Layouts, type SavedLayout } from './HomeApp';
import { LIBRARY, viewOf, type Home } from './Widgets';
import { Toast, type Notice } from '@/components/Toast';
import { TabPill } from '@/components/TabPill';

type Items = HomeLayout['items'];
/** Where a widget goes: beside another one, in the empty slot after it (`span`), or at the end (`beside` is null). */
interface Spot { beside: string | null; side?: 'before' | 'after'; span?: number }

const LABEL: Record<Breakpoint, string> = { desktop: 'Desktop', tablet: 'Tablet', phone: 'Phone' };
const END: Spot = { beside: null };
const SIZE: Record<number, string> = { 3: 'Quarter', 4: 'Third', 5: 'Under half', 6: 'Half', 7: 'Over half', 8: 'Two thirds', 9: 'Three quarters', 12: 'Full row' };

// The widths a widget can have on each board. A width of 5 or more fills a tablet's row.
const ROOM = {
  two: { widths: [4, 12], size: (s: number) => (s >= 5 ? 12 : 6) },
  laptop: { widths: [4, 5, 6, 7, 8, 9, 12], size: laptopSpan },
  wide: { widths: [3, 4, 5, 6, 7, 8, 9, 12], size: (s: number) => s },
};

interface Props {
  home: Home;
  bp: Breakpoint;
  layouts: Layouts;
  notice: Notice;
  setNotice: (n: Notice) => void;
  onSwitch: (bp: Breakpoint) => void;
  onSaved: (l: Layouts) => void;
  onExit: () => void;
}

// Edits stay local per screen size until "Save layout"; Cancel drops them.
export function Customize({ home, bp, layouts, notice, setNotice, onSwitch, onSaved, onExit }: Props) {
  const [drafts, setDrafts] = useState(() => ({ desktop: layouts.desktop.layout, tablet: layouts.tablet.layout, phone: layouts.phone.layout }));
  const [saving, setSaving] = useState(false);
  const wide = useWide();
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? wide;
  const [spot, setSpot] = useState(END); // where the library's Add buttons put a widget
  const [editing, setEditing] = useState<string | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const chip = useRef<HTMLDivElement>(null);
  const landed = useRef<string | null>(null);
  const { all, main } = useWidths(page);
  const draft = drafts[bp];
  const setItems = (items: Items) => setDrafts((d) => ({ ...d, [bp]: { ...d[bp], items } }));
  const title = (id: string) => [widgetOf(id)?.title ?? id, id.split(':')[1]].filter(Boolean).join(' ');

  // The board is as wide as the real Home and shrinks to fit beside the panel. On a phone the widgets are stacked at full size.
  const stacked = all < 620;
  const boardWidth = bp === 'phone' ? 400 : bp === 'tablet' ? 760 : all >= 900 ? all : 1200;
  const zoom = stacked ? 1 : Math.min(1, main / boardWidth);
  const room = bp === 'tablet' ? 'two' : boardWidth >= 1160 ? 'wide' : 'laptop';
  const { widths, size } = ROOM[room];

  useEffect(() => {
    if (landed.current) page.current?.querySelector(`[data-widget="${landed.current}"]`)?.scrollIntoView({ block: 'nearest' });
    landed.current = null;
  }, [drafts]);

  function change(items: Items, text: string, id?: string) {
    const before = drafts;
    landed.current = id ?? null;
    setItems(items);
    setNotice({ text, action: { label: 'Undo', run: () => setDrafts(before) } });
  }
  const placeOf = (items: Items, id: string) => {
    const visible = items.filter((i) => !i.hidden);
    return `place ${visible.findIndex((i) => i.id === id) + 1} of ${visible.length}`;
  };

  function put(id: string, to: Spot) {
    const items = placeWidget(draft.items, id, to.beside, to.side, to.span);
    if (items !== draft.items) change(items, `${title(id)} moved to ${placeOf(items, id)}`, id);
  }
  function add(id: WidgetId, style: string, to: Spot) {
    const { items, added } = addWidget(draft.items, id, style);
    if (items.length > MAX_WIDGETS) return setNotice(`Home holds up to ${MAX_WIDGETS} widgets. Remove a copy to add another.`);
    const placed = placeWidget(items, added, to.beside, to.side, to.span);
    change(placed, `${title(added)} added in ${placeOf(placed, added)}`, added);
    setSpot(END);
  }
  function step(id: string, by: -1 | 1) {
    const visible = draft.items.filter((i) => !i.hidden);
    const beside = visible[visible.findIndex((i) => i.id === id) + by];
    if (beside) put(id, { beside: beside.id, side: by < 0 ? 'before' : 'after' });
  }
  function restyle(id: string, style: string) {
    setItems(draft.items.map((i) => (i.id === id ? { ...i, style } : i)));
  }
  // A copy goes away; the widget itself only hides, so it keeps its width and style.
  function remove(id: string) {
    change(id.includes(':') ? draft.items.filter((i) => i.id !== id) : draft.items.map((i) => (i.id === id ? { ...i, hidden: true } : i)), `${title(id)} removed`);
    setSpot(END);
  }

  const widthsOf = (id: string) => { const w = widgetOf(id)!; return bp === 'phone' ? [] : widths.filter((s) => (s >= w.minSpan || size(s) === size(w.minSpan)) && (s <= w.maxSpan || (s === 12 && size(w.maxSpan) === 12))); };

  function openLibrary(to: Spot) {
    setSpot(to);
    setChosen(true);
    requestAnimationFrame(() => document.getElementById('widget-library')?.focus({ preventScroll: true }));
  }
  function closeLibrary() {
    setChosen(false);
    setSpot(END);
    toggle.current?.focus({ preventScroll: true });
  }

  // A small label follows the pointer, and a line or a slot shows where the widget lands.
  function drag(e: React.PointerEvent<HTMLElement>, name: string, onDrop: (to: Spot) => void) {
    const root = page.current!;
    let to: Spot | null = null;
    startDrag(e, {
      zone: '.board [data-widget], .board [data-slot]', follow: false, scroll: true,
      onMove: (target, at) => {
        root.dataset.placing = '';
        chip.current!.textContent = name;
        chip.current!.style.transform = `translate(${at.clientX + 14}px, ${at.clientY + 14}px)`;
        to = target && spotAt(target, at);
      },
      onEnd: () => { delete root.dataset.placing; },
      onDrop: () => { if (to) onDrop(to); },
    });
  }

  async function save() {
    setSaving(true);
    const next: Layouts = { ...layouts };
    try {
      for (const b of BREAKPOINTS) {
        if (drafts[b] === layouts[b].layout) continue;
        next[b] = await api<SavedLayout>(`/home/layout?breakpoint=${b}`, { method: 'PUT', body: { layout: drafts[b], baseVersion: layouts[b].version } });
      }
      onSaved(next);
      leave();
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

  function leave() {
    setNotice(''); // its Undo has nothing left to undo
    onExit();
  }

  const place = spot.beside === null ? 'at the end' : `in the empty slot after ${title(spot.beside)}`;
  return (
    <div className="page home customize" ref={page}>
      <div className="custom-bar">
        <b>Customizing Home</b>
        <div role="tablist" aria-label="Layout for" className="pills"><TabPill />
          {BREAKPOINTS.map((b) => <button key={b} role="tab" aria-selected={b === bp} className="pill" onClick={() => { setSpot(END); onSwitch(b); }}>{LABEL[b]}</button>)}
        </div>
        <button ref={toggle} className="btn" aria-expanded={open} aria-controls="widget-library" onClick={() => (open ? closeLibrary() : openLibrary(END))}><PanelRight size={15} /> Widgets</button>
        <button className="btn g" onClick={() => void reset()}>Reset to default</button>
        <button className="btn" onClick={leave}>Cancel</button>
        <button className="btn p" disabled={saving} onClick={() => void save()}>Save layout</button>
      </div>

      <div className="customize-cols">
        <div className="customize-main">
          <p className="sub">Drag a widget to move it{bp !== 'phone' && ', or drag its right edge to make it bigger or smaller'}. Each screen size keeps its own layout.</p>
          <div className="board" style={{ '--zoom': zoom, width: stacked || !all ? undefined : boardWidth } as React.CSSProperties}>
            <WidgetGrid layout={draft} slots={{
              room,
              draw: (after, columns) => {
                const here = { beside: after, span: room === 'two' ? 4 : columns };
                return <button className="slot" data-slot={after} data-span={here.span} aria-pressed={open && spot.beside === after} onClick={() => openLibrary(here)}><span><Plus size={16} /> Empty slot</span><small>Leave it and {title(after)} fills it</small></button>;
              },
            }} render={(item) => {
              const { id } = item;
              const def = widgetOf(id);
              const View = viewOf(item);
              if (!def || !View) return null;
              const { styles } = LIBRARY[def.id];
              const sizes = widthsOf(id);
              const at = Math.max(0, sizes.findLastIndex((s) => size(s) <= size(item.span)));
              const resize = (span: number) => change(resizeWidget(draft.items, id, span, size), `${title(id)} is now ${SIZE[span]!.toLowerCase()}`, id);
              return (
                <section className="card edit-card" aria-label={title(id)} data-editing={editing === id || undefined}
                  onPointerDown={(e) => drag(e, title(id), (to) => put(id, to))}
                  onClick={(e) => { if (!(e.target as HTMLElement).closest('button, select, label, [role=slider]')) setEditing(editing === id ? null : id); }}>
                  <div className="edit-bar">
                    <GripVertical size={15} aria-hidden />
                    <h2>{title(id)}</h2>
                    <button className="btn g i" aria-label={`Edit ${title(id)}`} title="Size, style and place" aria-expanded={editing === id} onClick={() => setEditing(editing === id ? null : id)}><SlidersHorizontal size={15} /></button>
                    <button className="btn g i" aria-label={`Remove ${title(id)}`} title="Remove" onClick={() => remove(id)}><X size={15} /></button>
                    {editing === id && (
                      <div className="edit-more">
                        {sizes.length > 1 && (
                          <div role="group" aria-label={`Size of ${title(id)}`}>
                            <button className="btn i" aria-label="Smaller" disabled={at === 0} onClick={() => resize(sizes[at - 1]!)}><Minus size={14} /></button>
                            <span>{SIZE[sizes[at]!]}</span>
                            <button className="btn i" aria-label="Bigger" disabled={at === sizes.length - 1} onClick={() => resize(sizes[at + 1]!)}><Plus size={14} /></button>
                          </div>
                        )}
                        <div role="group" aria-label={`Place of ${title(id)}`}>
                          <button className="btn i" aria-label={`Move ${title(id)} earlier`} onClick={() => step(id, -1)}><ArrowLeft size={14} /></button>
                          <span>Move</span>
                          <button className="btn i" aria-label={`Move ${title(id)} later`} onClick={() => step(id, 1)}><ArrowRight size={14} /></button>
                        </div>
                        {styles.length > 1 && (
                          <label onPointerDown={(e) => e.stopPropagation()}>Style
                            <select className="field" aria-label={`Style of ${title(id)}`} value={styles.find((x) => x.id === item.style)?.id ?? styles[0].id} onChange={(e) => restyle(id, e.target.value)}>
                              {styles.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                            </select>
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                  <Preview key={item.style} home={home} View={View} />
                  {sizes.length > 1 && (
                    <Edge label={`Size of ${title(id)}`} text={SIZE[sizes[at]!]!} sizes={sizes} at={at} share={(s) => size(s) / 12} onStep={resize}
                      onDrag={(span) => setItems(resizeWidget(draft.items, id, span, size))}
                      onDone={(span) => resize(span)} />
                  )}
                </section>
              );
            }} />
            <button className="slot slot-end" data-slot="" onClick={() => openLibrary(END)}><span><Plus size={16} /> Add at the end</span></button>
          </div>
        </div>
        {open && <Gallery home={home} items={draft.items} goesTo={place} onAdd={(id, style) => add(id, style, spot)} onClose={closeLibrary}
          onDrag={(e, id, style) => drag(e, widgetOf(id)!.title, (to) => add(id, style, to))} />}
      </div>

      <div ref={chip} className="drag-chip" aria-hidden />
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}

/** The room for the page, and what is left of it beside the library. */
function useWidths(page: React.RefObject<HTMLElement | null>) {
  const [widths, setWidths] = useState({ all: 0, main: 0 });
  useLayoutEffect(() => {
    const cols = page.current!.querySelector<HTMLElement>('.customize-cols')!, main = cols.firstElementChild as HTMLElement;
    const measure = () => setWidths((w) => (w.all === cols.clientWidth && w.main === main.clientWidth ? w : { all: cols.clientWidth, main: main.clientWidth }));
    const resized = new ResizeObserver(measure);
    resized.observe(cols);
    resized.observe(main);
    return () => resized.disconnect();
  }, [page]);
  return widths;
}

function spotAt(target: HTMLElement, at: PointerEvent): Spot {
  if (target.dataset.slot !== undefined) return target.dataset.slot ? { beside: target.dataset.slot, span: Number(target.dataset.span) } : END;
  const box = target.getBoundingClientRect();
  // A widget that fills its row has room above and below it, others left and right.
  const full = box.width > target.parentElement!.getBoundingClientRect().width * .9;
  const before = full ? at.clientY < box.top + box.height / 2 : at.clientX < box.left + box.width / 2;
  target.dataset.side = full ? (before ? 'top' : 'bottom') : before ? 'left' : 'right';
  return { beside: target.dataset.widget!, side: before ? 'before' : 'after' };
}
