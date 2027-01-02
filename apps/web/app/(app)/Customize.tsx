'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, GripVertical, Minus, PanelRight, Plus, Rows2, SlidersHorizontal, X } from 'lucide-react';
import {
  addWidget, BREAKPOINTS, columnsOf, laptopSpan, MAX_WIDGETS, placeWidget, removeWidget, resizeWidget, widgetOf, widthRange, type Breakpoint, type HomeLayout,
} from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { useWide } from '@/lib/phone';
import { Edge } from './Edge';
import { Gallery, Preview, type LibraryEntry } from './Gallery';
import type { Layouts, SavedLayout } from './layouts';
import { useLift, type Spot } from './lift';
import { WidgetGrid } from './WidgetGrid';
import { Toast, type Notice } from '@/components/Toast';
import { TabPill } from '@/components/TabPill';

type Items = HomeLayout['items'];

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
  page: string; // whose layout it is
  title: string;
  library: LibraryEntry[];
  bp: Breakpoint;
  layouts: Layouts;
  wideFrom?: number; // px of room where the CSS shows the full twelve columns
  onSwitch: (bp: Breakpoint) => void;
  onSaved: (l: Layouts) => void;
  onExit: () => void;
}

// Edits stay local per screen size until "Save layout"; Cancel drops them.
export function Customize({ page: layoutPage, title: pageTitle, library, bp, layouts, wideFrom = 1160, onSwitch, onSaved, onExit }: Props) {
  const [notice, setNotice] = useState<Notice>('');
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
  const here = pageTitle === 'Home' ? 'Home' : 'this page';
  const url = (b: Breakpoint) => `/home/layout?page=${layoutPage}&breakpoint=${b}`;
  const title = (id: string) => [widgetOf(id)?.title ?? id, id.split(':')[1]].filter(Boolean).join(' ');

  // The board is as wide as the real Home and shrinks to fit beside the panel. On a phone the widgets are stacked at full size.
  const stacked = all < 620;
  const boardWidth = bp === 'phone' ? 400 : bp === 'tablet' ? 760 : all >= 900 ? all : 1200;
  const zoom = stacked ? 1 : Math.min(1, main / boardWidth);
  const room = bp === 'tablet' ? 'two' : boardWidth >= wideFrom ? 'wide' : 'laptop';
  const { widths, size } = ROOM[room];
  const { remember, carry, shrink } = useLift(page, zoom, drafts);
  const setItems = (items: Items) => { remember(); setDrafts((d) => ({ ...d, [bp]: { ...d[bp], items } })); };

  useEffect(() => {
    if (landed.current) page.current?.querySelector(`[data-widget="${landed.current}"]`)?.scrollIntoView({ block: 'nearest' });
    landed.current = null;
  }, [drafts]);

  function change(items: Items, text: string, id?: string) {
    const before = drafts;
    landed.current = id ?? null;
    setItems(items);
    setNotice({ text, action: { label: 'Undo', run: () => { remember(); setDrafts(before); } } });
  }
  const placeOf = (items: Items, id: string) => {
    const visible = items.filter((i) => !i.hidden);
    return `place ${visible.findIndex((i) => i.id === id) + 1} of ${visible.length}`;
  };

  function put(id: string, to: Spot) {
    const items = placeWidget(draft.items, id, to.beside, to.side, to.span);
    if (items !== draft.items) change(items, `${title(id)} moved to ${placeOf(items, id)}`, id);
  }
  const FULL = `${pageTitle} holds up to ${MAX_WIDGETS} widgets. Remove a copy to add another.`;
  function add(id: string, style: string, to: Spot) {
    const { items, added } = addWidget(draft.items, id, style);
    if (items.length > MAX_WIDGETS) return setNotice(FULL);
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
  function remove(id: string) {
    shrink(id);
    change(removeWidget(draft.items, id), `${title(id)} removed`);
    setSpot(END);
  }

  const columns = columnsOf(draft.items);
  const columnOf = (id: string) => columns.find((c) => c.some((i) => i.id === id))!;
  const widthsOf = (id: string) => {
    if (bp === 'phone') return [];
    const { min, max } = widthRange(columnOf(id));
    return widths.filter((s) => (s >= min || size(s) === size(min)) && (s <= max || (s === 12 && size(max) === 12)));
  };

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

  // The layout changes while you hold the widget, always counted from where the drag started.
  function move(e: React.PointerEvent<HTMLElement>, id: string) {
    let items = draft.items;
    carry(e, {
      id,
      onSpot: (to) => setItems(items = placeWidget(draft.items, id, to.beside, to.side, to.span)),
      onDrop: () => { if (items.some((i, n) => i !== draft.items[n])) change(items, `${title(id)} moved to ${placeOf(items, id)}`); },
      onCancel: () => setItems(draft.items),
    });
  }
  // From the library its picture follows the pointer until it is over the page; from there it is the widget itself.
  function bring(e: React.PointerEvent<HTMLElement>, widget: string, style: string) {
    const { items: start, added } = addWidget(draft.items, widget, style);
    const picture = e.currentTarget.querySelector('.gallery-preview')!, box = picture.getBoundingClientRect();
    let items: Items | null = null;
    const full = start.length > MAX_WIDGETS;
    const show = (on: boolean) => { chip.current!.style.visibility = on ? '' : 'hidden'; };
    const end = () => { delete page.current!.dataset.placing; chip.current!.replaceChildren(); };
    carry(e, {
      id: added, start: box,
      onLift: () => { page.current!.dataset.placing = ''; chip.current!.style.width = `${box.width}px`; chip.current!.replaceChildren(picture.cloneNode(true)); },
      onMove: (at) => { chip.current!.style.transform = `translate(${at.clientX - (e.clientX - box.left)}px, ${at.clientY - (e.clientY - box.top)}px)`; show(!items); },
      onSpot: (to) => { if (full) return; setItems(items = placeWidget(start, added, to.beside, to.side, to.span)); show(false); },
      onDrop: () => {
        end();
        if (full) setNotice(FULL); else if (items) change(items, `${title(added)} added in ${placeOf(items, added)}`);
        setSpot(END);
      },
      onCancel: () => { end(); setItems(draft.items); },
    });
  }

  async function save() {
    setSaving(true);
    const next: Layouts = { ...layouts };
    try {
      for (const b of BREAKPOINTS) {
        if (drafts[b] === layouts[b].layout) continue;
        next[b] = await api<SavedLayout>(url(b), { method: 'PUT', body: { layout: drafts[b], baseVersion: layouts[b].version } });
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
      await api(url(bp), { method: 'DELETE' });
      const fresh = await api<SavedLayout>(url(bp));
      onSaved({ ...layouts, [bp]: fresh });
      setDrafts((d) => ({ ...d, [bp]: fresh.layout }));
      setNotice(`${LABEL[bp]} layout is back to the default`);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'That did not reset');
    }
  }

  const place = spot.beside === null ? 'at the end' : `in the empty slot after ${title(spot.beside)}`;
  return (
    <div className="customize" ref={page}>
      <div className="custom-bar">
        <b>Customizing {pageTitle}</b>
        <div role="tablist" aria-label="Layout for" className="pills"><TabPill />
          {BREAKPOINTS.map((b) => <button key={b} role="tab" aria-selected={b === bp} className="pill" onClick={() => { setSpot(END); onSwitch(b); }}>{LABEL[b]}</button>)}
        </div>
        <button ref={toggle} className="btn" aria-expanded={open} aria-controls="widget-library" onClick={() => (open ? closeLibrary() : openLibrary(END))}><PanelRight size={15} /> Widgets</button>
        <button className="btn g" onClick={() => void reset()}>Reset to default</button>
        <button className="btn" onClick={onExit}>Cancel</button>
        <button className="btn p" disabled={saving} onClick={() => void save()}>Save layout</button>
      </div>

      <div className="customize-cols">
        <div className="customize-main">
          <p className="sub">Drag a widget to move it{bp !== 'phone' && ': beside, above or below another one. Drag its right edge to make it bigger or smaller'}. Each screen size keeps its own layout.</p>
          <div className="layout-board" style={{ '--zoom': zoom, width: stacked || !all ? undefined : boardWidth } as React.CSSProperties}>
            <WidgetGrid layout={draft} slots={{
              room,
              draw: (after, columns) => {
                const to = { beside: after, span: room === 'two' ? 4 : columns };
                return <button className="slot" data-slot={after} data-span={to.span} aria-pressed={open && spot.beside === after} onClick={() => openLibrary(to)}><span><Plus size={16} /> Empty slot</span><small>Leave it and {title(after)} fills it</small></button>;
              },
            }} render={(item) => {
              const { id } = item;
              const def = widgetOf(id);
              const entry = library.find((w) => w.id === def?.id);
              if (!entry) return null;
              const { styles } = entry;
              const style = styles.find((x) => x.id === item.style) ?? styles[0]!;
              const column = columnOf(id);
              const above = columns[columns.indexOf(column) - 1]?.at(-1);
              const width = column[0]!.span;
              const sizes = widthsOf(id);
              const at = Math.max(0, sizes.findLastIndex((s) => size(s) <= size(width)));
              const resize = (span: number) => change(resizeWidget(draft.items, id, span, size), `${title(id)} is now ${SIZE[span]!.toLowerCase()}`, id);
              return (
                <section className="card edit-card" aria-label={title(id)} data-editing={editing === id || undefined}
                  onPointerDown={(e) => move(e, id)}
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
                        {bp !== 'phone' && (column.length > 1
                          ? <button className="btn" onClick={() => put(id, { beside: column.find((i) => i.id !== id)!.id, side: 'after' })}><Rows2 size={14} /> Give it its own column</button>
                          : above && <button className="btn" onClick={() => put(id, { beside: above.id, side: 'below' })}><Rows2 size={14} /> Put under {title(above.id)}</button>)}
                        {styles.length > 1 && (
                          <label onPointerDown={(e) => e.stopPropagation()}>Style
                            <select className="field" aria-label={`Style of ${title(id)}`} value={style.id} onChange={(e) => restyle(id, e.target.value)}>
                              {styles.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                            </select>
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                  <Preview key={item.style} node={style.node} />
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
        {open && <Gallery library={library} items={draft.items} page={here} goesTo={place} onAdd={(id, style) => add(id, style, spot)} onClose={closeLibrary}
          onDrag={bring} />}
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
