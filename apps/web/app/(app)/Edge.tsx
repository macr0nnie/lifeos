'use client';
import { useLayoutEffect, useRef } from 'react';
import { reduced } from '@/lib/motion';

interface Props {
  label: string;
  text: string; // the size now, in words
  sizes: number[];
  at: number;
  share: (size: number) => number; // the part of the row a size fills
  onStep: (size: number) => void;
  onDrag: (size: number) => void;
  onDone: (size: number) => void;
}

const GLIDE = { duration: 380, easing: 'cubic-bezier(.25, 1.08, .4, 1)' };
/** Past the smallest or biggest size the edge gives a little, then holds. */
const stretch = (px: number) => px / (1 + px / 40);

/** The right edge of a widget in Customize: drag it, or use the arrow keys, to make the widget bigger or smaller. */
export function Edge({ label, text, sizes, at, share, onStep, onDrag, onDone }: Props) {
  // The start of the drag, so every move counts from there and not from the last step.
  const from = useRef<{ x: number; width: number; row: number; start: number; size: number; card: HTMLElement; column: HTMLElement[]; beside: HTMLElement[]; zoom: number; drag: Props['onDrag']; done: Props['onDone'] } | null>(null);
  const move = (e: React.PointerEvent) => {
    const f = from.current;
    if (!f) return;
    const [min, max, raw] = [share(sizes[0]!) * f.row, share(sizes.at(-1)!) * f.row, f.width + e.clientX - f.x];
    const width = raw > max ? max + stretch(raw - max) : raw < min ? min - stretch(min - raw) : raw;
    for (const card of f.column) card.style.width = `${width / f.zoom}px`;
    const wanted = width / f.row;
    const size = sizes.reduce((best, s) => (Math.abs(share(s) - wanted) < Math.abs(share(best) - wanted) ? s : best));
    if (size !== f.size) f.drag(size);
    f.size = size;
    makeRoom();
  };
  /** The widgets on the other side of the edge move with it, so the gap between them stays the same. */
  const makeRoom = () => {
    const f = from.current;
    if (!f) return;
    const cell = f.card.parentElement!, mine = (cell.closest<HTMLElement>('.widget-column') ?? cell), next = mine.nextElementSibling;
    const beside = next?.matches('[data-widget], .widget-column') && Math.abs(next.getBoundingClientRect().top - mine.getBoundingClientRect().top) < 2 ? next : null;
    const cards = [...(beside?.querySelectorAll<HTMLElement>('.edit-card') ?? [])];
    for (const card of f.beside) if (!cards.includes(card)) card.style.marginLeft = '';
    for (const card of cards) card.style.marginLeft = `${f.card.offsetWidth - mine.offsetWidth}px`;
    f.beside = cards;
  };
  useLayoutEffect(makeRoom); // a new layout gives both another place to count from
  const letGo = () => {
    const f = from.current;
    from.current = null;
    if (!f) return null;
    const was = f.card.offsetWidth, margins = f.beside.map((card) => card.style.marginLeft);
    for (const card of [...f.column, ...f.beside]) card.style.width = card.style.marginLeft = '';
    if (reduced()) return f;
    for (const card of f.column) card.animate([{ width: `${was}px` }, { width: `${f.card.offsetWidth}px` }], GLIDE);
    f.beside.forEach((card, n) => card.animate([{ marginLeft: margins[n]! }, { marginLeft: '0px' }], GLIDE));
    return f;
  };
  return (
    <span className="edit-edge" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={sizes.length - 1} aria-valuenow={at} aria-valuetext={text}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.button !== 0) return;
        const widget = e.currentTarget.closest<HTMLElement>('[data-widget]')!;
        e.currentTarget.setPointerCapture(e.pointerId);
        from.current = { x: e.clientX, width: widget.getBoundingClientRect().width, row: widget.closest('.widgets')!.getBoundingClientRect().width, start: sizes[at]!, size: sizes[at]!, card: widget.firstElementChild as HTMLElement, column: [...(widget.closest('.widget-column') ?? widget).querySelectorAll<HTMLElement>('.edit-card')], beside: [], zoom: widget.getBoundingClientRect().width / widget.offsetWidth, drag: onDrag, done: onDone };
      }}
      onPointerMove={move}
      onPointerUp={() => { const f = letGo(); if (f && f.size !== f.start) f.done(f.size); }}
      onPointerCancel={() => { const f = letGo(); f?.drag(f.start); }}
      onKeyDown={(e) => {
        const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
        if (!by) return;
        e.preventDefault();
        const next = sizes[at + by];
        if (next) onStep(next);
      }}><i /></span>
  );
}
