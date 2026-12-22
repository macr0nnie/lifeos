'use client';
import { useEffect, useRef } from 'react';

export const SPRING = 'cubic-bezier(.34,1.56,.64,1)';
export const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// FLIP: after a move, slide the element from where it was (a point or a rect) into its new place.
export function flipFrom(el: Element | null, from: { x: number; y: number }, lifted = false) {
  if (!el || reduced()) return;
  const r = el.getBoundingClientRect();
  const dx = from.x - (r.left + r.width / 2), dy = from.y - (r.top + r.height / 2);
  el.animate([{ transform: `translate(${dx}px, ${dy}px)${lifted ? ' scale(1.02)' : ''}` }, { transform: 'none' }], { duration: 280, easing: SPRING });
}

export function shake(el: Element | null) {
  if (!el || reduced()) return;
  el.animate([{ transform: 'none' }, { transform: 'translateX(-2px)' }, { transform: 'translateX(2px)' }, { transform: 'translateX(-2px)' }, { transform: 'none' }], { duration: 240 });
}

// Press and hold repeats: once at once, then every 110 ms after 400 ms. Keyboard presses arrive as clicks.
export function useHold(fn: () => void) {
  const latest = useRef(fn);
  useEffect(() => { latest.current = fn; });
  const timers = useRef<{ wait?: ReturnType<typeof setTimeout>; every?: ReturnType<typeof setInterval> }>({});
  const stop = () => { clearTimeout(timers.current.wait); clearInterval(timers.current.every); };
  useEffect(() => stop, []);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      latest.current();
      stop();
      timers.current.wait = setTimeout(() => { timers.current.every = setInterval(() => latest.current(), 110); }, 400);
    },
    onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
    onClick: (e: React.MouseEvent) => { if (e.detail === 0) latest.current(); },
  };
}

// Folds a row away (height and opacity), then resolves so the caller can drop it from the list.
export function collapse(el: Element | null): Promise<void> {
  if (!(el instanceof HTMLElement) || reduced()) return Promise.resolve();
  el.style.overflow = 'hidden';
  const a = el.animate([{ height: `${el.offsetHeight}px`, opacity: 1 }, { height: '0px', minHeight: '0px', opacity: 0 }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
  return a.finished.then(() => undefined, () => undefined);
}
