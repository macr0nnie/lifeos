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
  const touch = useRef({ on: false, held: false });
  const timers = useRef<{ wait?: ReturnType<typeof setTimeout>; every?: ReturnType<typeof setInterval> }>({});
  const stop = () => { clearTimeout(timers.current.wait); clearInterval(timers.current.every); };
  useEffect(() => stop, []);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      touch.current = { on: e.pointerType === 'touch', held: false };
      if (!touch.current.on) latest.current();
      stop();
      timers.current.wait = setTimeout(() => { if (touch.current.on) { touch.current.held = true; latest.current(); } timers.current.every = setInterval(() => latest.current(), 110); }, 400);
    },
    onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
    // A finger counts when it lets go, so a swipe that starts on the button only scrolls.
    onClick: (e: React.MouseEvent) => { if (e.detail === 0 || (touch.current.on && !touch.current.held)) latest.current(); touch.current.on = false; },
  };
}

// Folds a row away (height and opacity), then resolves so the caller can drop it from the list.
export function collapse(el: Element | null): Promise<void> {
  if (!(el instanceof HTMLElement) || reduced()) return Promise.resolve();
  el.style.overflow = 'hidden';
  const a = el.animate([{ height: `${el.offsetHeight}px`, opacity: 1 }, { height: '0px', minHeight: '0px', opacity: 0 }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
  return a.finished.then(() => undefined, () => undefined);
}

function flying(x: number, y: number, size: number, color: string) {
  const dot = document.createElement('span');
  dot.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:${size}px;height:${size}px;margin:-${size / 2}px;border-radius:50%;background:${color};pointer-events:none;z-index:60`;
  document.body.append(dot);
  return dot;
}
const middle = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

/** Dots that jump out of whatever was just done. More dots for a bigger moment. */
export function sparks(el: Element | null, color: string, count = 10) {
  if (!el || reduced()) return;
  const { x, y } = middle(el);
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2, far = 32 + (i % 3) * 12;
    const dot = flying(x, y, 7, color);
    dot.animate([{ transform: 'scale(.4)', opacity: 1 }, { transform: `translate(${Math.cos(angle) * far}px, ${Math.sin(angle) * far}px)`, opacity: 0 }], { duration: 600, easing: 'cubic-bezier(.2,.8,.2,1)' }).onfinish = () => dot.remove();
  }
}

/** One dot that flies from a point to an element, such as earned XP to its counter. */
export function flyTo(from: { x: number; y: number }, target: Element | null, color: string) {
  if (!target || reduced()) return;
  const to = middle(target);
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const dot = flying(from.x, from.y, 11, color);
  dot.animate([{ transform: 'none' }, { transform: `translate(${dx * 0.4}px, ${dy * 0.5 - 40}px) scale(1.3)`, offset: 0.45 }, { transform: `translate(${dx}px, ${dy}px) scale(.6)` }], { duration: 620, easing: 'ease-in-out' }).onfinish = () => {
    dot.remove();
    target.animate([{ transform: 'none' }, { transform: 'scale(1.12)' }, { transform: 'none' }], { duration: 280, easing: SPRING });
  };
}
