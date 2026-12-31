'use client';
import { useRef } from 'react';
import { ChevronsLeftRight } from 'lucide-react';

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

/** The right edge of a widget in Customize: drag it, or use the arrow keys, to make the widget bigger or smaller. */
export function Edge({ label, text, sizes, at, share, onStep, onDrag, onDone }: Props) {
  // The start of the drag, so every move counts from there and not from the last step.
  const from = useRef<{ x: number; width: number; row: number; start: number; size: number; drag: Props['onDrag']; done: Props['onDone'] } | null>(null);
  const move = (e: React.PointerEvent) => {
    const f = from.current;
    if (!f) return;
    const wanted = (f.width + e.clientX - f.x) / f.row;
    const size = sizes.reduce((best, s) => (Math.abs(share(s) - wanted) < Math.abs(share(best) - wanted) ? s : best));
    if (size !== f.size) f.drag(size);
    f.size = size;
  };
  return (
    <span className="edit-edge" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={sizes.length - 1} aria-valuenow={at} aria-valuetext={text}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.button !== 0) return;
        const widget = e.currentTarget.closest<HTMLElement>('[data-widget]')!;
        e.currentTarget.setPointerCapture(e.pointerId);
        from.current = { x: e.clientX, width: widget.getBoundingClientRect().width, row: widget.parentElement!.getBoundingClientRect().width, start: sizes[at]!, size: sizes[at]!, drag: onDrag, done: onDone };
      }}
      onPointerMove={move}
      onPointerUp={() => { const f = from.current; from.current = null; if (f && f.size !== f.start) f.done(f.size); }}
      onPointerCancel={() => { const f = from.current; from.current = null; f?.drag(f.start); }}
      onKeyDown={(e) => {
        const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
        if (!by) return;
        e.preventDefault();
        const next = sizes[at + by];
        if (next) onStep(next);
      }}><i><ChevronsLeftRight size={14} aria-hidden /></i></span>
  );
}
