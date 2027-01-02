'use client';
import { useLayoutEffect, useRef } from 'react';
import { startDrag } from '@/lib/drag';
import { reduced } from '@/lib/motion';

/** Where a widget goes: beside, above or below another one, in the empty slot after it (`span`), or at the end (`beside` is null). */
export interface Spot { beside: string | null; side?: 'before' | 'after' | 'above' | 'below'; span?: number }

/** A place on the board at rest, in page coordinates. Widgets slide, so what is drawn is not always where things are. */
interface Place { id?: string; slot?: Spot; left: number; top: number; width: number; height: number; fillsRow: boolean; stacked: boolean }
interface Held { id: string; x: number; y: number; grab: [number, number]; shift: [number, number]; size?: [number, number] }
interface Carry {
  id: string;
  start?: DOMRect; // where it was picked up, when it is not on the board yet
  onSpot: (spot: Spot) => void; // the others make room while you still hold it
  onLift?: () => void;
  onMove?: (e: PointerEvent, over: boolean) => void;
  onDrop: () => void;
  onCancel: () => void;
}

const GLIDE = 'cubic-bezier(.25, 1.08, .4, 1)', GLIDE_MS = 380;
const SIZE = ['width', 'height', 'marginRight', 'marginBottom', 'translate'] as const;
const HAND = { width: 420, height: 320 }; // a big widget shrinks to this in your hand, so you see where it goes

/** Drags a widget by hand: it lifts and follows the pointer, the others slide out of its way, and it settles where you let go. */
export function useLift(root: React.RefObject<HTMLElement | null>, zoom: number, drawn: unknown) {
  const held = useRef<Held | null>(null);
  const places = useRef<Place[]>([]);
  const before = useRef<Map<string, DOMRect> | null>(null);

  const cells = () => [...root.current!.querySelectorAll<HTMLElement>('.layout-board [data-widget]')];
  const cellOf = (id: string) => root.current?.querySelector<HTMLElement>(`.layout-board [data-widget="${id}"]`);

  function measure() {
    const row = root.current!.querySelector('.layout-board .widgets')!.getBoundingClientRect().width;
    places.current = [...root.current!.querySelectorAll<HTMLElement>('.layout-board [data-widget], .layout-board [data-slot]')].map((el) => {
      const { left, top, width, height } = el.getBoundingClientRect();
      const { widget, slot, span } = el.dataset;
      return {
        id: widget, slot: slot === undefined ? undefined : slot ? { beside: slot, span: Number(span) } : { beside: null },
        left: left + scrollX, top: top + scrollY, width, height, fillsRow: width > row * .9, stacked: !!el.closest('.widget-column'),
      };
    });
  }

  /** Keeps the widget under the pointer, wherever its own place is now. */
  function follow() {
    const h = held.current, cell = h && cellOf(h.id), at = h && places.current.find((p) => p.id === h.id);
    if (!h || !cell || !at) return;
    const card = cell.firstElementChild as HTMLElement;
    cell.dataset.held = 'up';
    if (!h.size) {
      card.style.height = 'auto';
      h.size = [at.width, card.offsetHeight * zoom];
    }
    // It keeps its size in your hand; the margins fill up its place, which can be bigger or smaller.
    const [width, height] = h.size;
    Object.assign(card.style, { width: `${width / zoom}px`, height: `${height / zoom}px`, marginRight: `${(at.width - width) / zoom}px`, marginBottom: `${(at.height - height) / zoom}px` });
    h.shift = [(h.x - (at.left - scrollX) - h.grab[0] * width) / zoom, (h.y - (at.top - scrollY) - h.grab[1] * height) / zoom];
    card.style.translate = `${h.shift[0]}px ${h.shift[1]}px`;
    card.style.transformOrigin = `${h.grab[0] * 100}% ${h.grab[1] * 100}%`;
    card.style.setProperty('--lift', String(Math.min(1.03, HAND.width / width, HAND.height / height)));
  }

  /** Gives the widget the size of its own place again. */
  function putDown(id: string) {
    const card = cellOf(id)?.firstElementChild as HTMLElement | undefined;
    if (card) for (const key of SIZE) card.style[key] = '';
  }

  /** Call before the layout changes: everything then slides from where it is drawn now. */
  function remember() {
    if (root.current) before.current = new Map(cells().map((el) => [el.dataset.widget!, el.getBoundingClientRect()]));
  }

  useLayoutEffect(() => {
    const from = before.current;
    before.current = null;
    if (!from) return;
    const all = cells();
    for (const el of all) for (const part of [el, el.firstElementChild!]) for (const a of part.getAnimations()) if (a.id === 'glide') a.cancel();
    if (held.current) putDown(held.current.id);
    measure();
    follow();
    if (reduced()) return;
    const options = { id: 'glide', duration: GLIDE_MS, easing: GLIDE };
    for (const el of all) {
      const id = el.dataset.widget!, old = from.get(id), now = el.getBoundingClientRect(), card = el.firstElementChild as HTMLElement;
      const mine = held.current?.id === id;
      if (card.style.marginLeft) continue; // it follows the edge of the widget beside it
      if (!old) { if (!mine) card.animate([{ opacity: 0, scale: .92 }, { opacity: 1, scale: 1 }], options); continue; }
      const [dx, dy] = [(old.left - now.left) / zoom, (old.top - now.top) / zoom];
      if (!mine && (Math.abs(dx) > 1 || Math.abs(dy) > 1)) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], options);
      if (!card.style.width && (Math.abs(old.width - now.width) > 1 || Math.abs(old.height - now.height) > 1)) {
        card.animate([{ width: `${old.width / zoom}px`, height: `${old.height / zoom}px` }, { width: `${now.width / zoom}px`, height: `${now.height / zoom}px` }], options);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new layout moves things
  }, [drawn]);

  function settle(id: string, shift: [number, number]) {
    const cell = cellOf(id), card = cell?.firstElementChild as HTMLElement | undefined;
    if (!cell || !card) return;
    cell.dataset.held = 'landing';
    const was = { width: card.style.width, height: card.style.height, marginRight: card.style.marginRight, marginBottom: card.style.marginBottom, translate: `${shift[0]}px ${shift[1]}px` };
    putDown(id);
    const done = () => { if (cell.dataset.held === 'landing') delete cell.dataset.held; };
    if (reduced()) return done();
    const landing = card.animate([was, { width: `${card.offsetWidth}px`, height: `${card.offsetHeight}px`, marginRight: '0px', marginBottom: '0px', translate: '0px 0px' }], { duration: GLIDE_MS, easing: GLIDE });
    landing.onfinish = landing.oncancel = done;
  }

  /** A picture of the widget shrinks away while the others close the gap. */
  function shrink(id: string) {
    const cell = cellOf(id), board = cell?.closest<HTMLElement>('.widgets');
    if (!cell || !board || reduced()) return;
    const [at, from] = [cell.getBoundingClientRect(), board.getBoundingClientRect()];
    const picture = cell.cloneNode(true) as HTMLElement;
    delete picture.dataset.widget;
    picture.inert = true;
    picture.ariaHidden = 'true';
    picture.style.cssText = `position: absolute; grid-area: auto; display: grid; pointer-events: none; left: ${(at.left - from.left) / zoom}px; top: ${(at.top - from.top) / zoom}px; width: ${at.width / zoom}px; height: ${at.height / zoom}px`;
    board.append(picture);
    const going = picture.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: .8 }], { duration: 200, easing: 'ease-in' });
    going.onfinish = going.oncancel = () => picture.remove();
  }

  function carry(e: React.PointerEvent<HTMLElement>, o: Carry) {
    const box = o.start ?? e.currentTarget.getBoundingClientRect();
    const mine: Held = { id: o.id, x: e.clientX, y: e.clientY, grab: [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height], shift: [0, 0], size: o.start ? undefined : [box.width, box.height] };
    let wanted = '', shown = '', wait: ReturnType<typeof setTimeout> | undefined, show: (() => void) | undefined;
    const aim = (spot: Spot | null) => {
      const key = spot ? JSON.stringify(spot) : '';
      if (key === wanted) return;
      clearTimeout(wait);
      wanted = key;
      show = spot && key !== shown ? () => { shown = key; show = undefined; o.onSpot(spot); } : undefined;
      // Passing over a widget doesn't move it; resting on one does. Going under one asks for a little longer.
      if (show) wait = setTimeout(show, spot!.side === 'above' || spot!.side === 'below' ? 260 : 90);
    };
    const end = () => { clearTimeout(wait); held.current = null; removeEventListener('scroll', follow); };
    startDrag(e, {
      zone: '.layout-board', follow: false, scroll: true,
      onStart: () => {
        for (const el of cells()) for (const a of el.getAnimations()) a.finish(); // places count at rest
        measure();
        held.current = mine;
        addEventListener('scroll', follow, { passive: true });
        navigator.vibrate?.(8);
        follow();
        o.onLift?.();
      },
      onMove: (over, at) => {
        [mine.x, mine.y] = [at.clientX, at.clientY];
        follow();
        o.onMove?.(at, !!over);
        aim(over && spotAt(places.current, mine));
      },
      onDrop: () => {
        show?.();
        end();
        o.onDrop();
        // After the last change is drawn, so it lands on its final place.
        requestAnimationFrame(() => settle(o.id, mine.shift));
      },
      onCancel: () => { end(); o.onCancel(); settle(o.id, mine.shift); },
    });
  }
  return { remember, carry, shrink };
}

function spotAt(places: Place[], { id, x, y }: Held): Spot | null {
  const [px, py] = [x + scrollX, y + scrollY];
  const at = places.find((p) => px >= p.left && px <= p.left + p.width && py >= p.top && py <= p.top + p.height);
  if (!at || at.id === id) return null; // its own place, or between two others: nothing changes
  if (at.slot) return at.slot;
  const beside = at.id!;
  const [fx, fy] = [(px - at.left) / at.width, (py - at.top) / at.height];
  // A widget that fills its row has room above and below it, others left and right, and in their column.
  if (at.fillsRow) return { beside, side: at.stacked ? (fy < .5 ? 'above' : 'below') : fy < .5 ? 'before' : 'after' };
  if (fx > .2 && fx < .8 && (fy < .3 || fy > .7)) return { beside, side: fy < .5 ? 'above' : 'below' };
  return { beside, side: fx < .5 ? 'before' : 'after' };
}
