'use client';

// Drag with pointer events, so mouse, pen and touch all work. A mouse drag starts after a small move;
// a touch drag starts after a short hold, so a quick swipe still scrolls the page.
export interface DragOptions {
  zone: string; // CSS selector of the places it can be dropped on
  follow?: boolean; // move the dragged element with the pointer (default true)
  onMove?: (target: HTMLElement | null, e: PointerEvent) => void;
  onDrop: (target: HTMLElement | null, e: PointerEvent) => void;
  onEnd?: () => void; // before onDrop, and also when the drag is cancelled
}

const HOLD_MS = 250;

export function startDrag(down: React.PointerEvent<HTMLElement>, o: DragOptions) {
  if (down.button !== 0) return;
  const el = down.currentTarget;
  const [x0, y0] = [down.clientX, down.clientY];
  const touch = down.pointerType === 'touch';
  let active = false;
  let over: HTMLElement | null = null;
  const hold = touch ? setTimeout(begin, HOLD_MS) : undefined;

  function begin() {
    active = true;
    el.dataset.dragging = '';
    el.style.pointerEvents = 'none'; // so the element under the pointer is the drop target
  }
  const find = (e: PointerEvent) => document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(o.zone) ?? null;
  const move = (e: PointerEvent) => {
    const far = Math.hypot(e.clientX - x0, e.clientY - y0);
    if (!active) {
      if (touch) { if (far > 8) end(); return; } // moved before the hold: let the page scroll
      if (far < 5) return;
      begin();
    }
    if (o.follow !== false) el.style.transform = `translate(${e.clientX - x0}px, ${e.clientY - y0}px)`;
    const target = find(e);
    if (target !== over) {
      over?.removeAttribute('data-over');
      target?.setAttribute('data-over', '');
      over = target;
    }
    o.onMove?.(target, e);
  };
  const up = (e: PointerEvent) => {
    const dropped = active;
    const target = dropped ? find(e) : null;
    end();
    if (!dropped) return;
    // The click that follows a drag is not a click on the item.
    const eat = (c: MouseEvent) => { c.preventDefault(); c.stopPropagation(); };
    window.addEventListener('click', eat, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', eat, { capture: true }), 0);
    o.onDrop(target, e);
  };
  const noScroll = (e: TouchEvent) => { if (active) e.preventDefault(); };
  const noMenu = (e: Event) => e.preventDefault();

  function end() {
    clearTimeout(hold);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', end);
    window.removeEventListener('touchmove', noScroll);
    el.removeEventListener('contextmenu', noMenu);
    delete el.dataset.dragging;
    el.style.pointerEvents = '';
    el.style.transform = '';
    over?.removeAttribute('data-over');
    o.onEnd?.();
  }
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', end);
  window.addEventListener('touchmove', noScroll, { passive: false });
  el.addEventListener('contextmenu', noMenu);
}

/** Alt + arrow key, for moving things without a pointer. */
export const altArrow = (e: React.KeyboardEvent) =>
  e.altKey && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) ? (e.key.slice(5).toLowerCase() as 'up' | 'down' | 'left' | 'right') : null;
