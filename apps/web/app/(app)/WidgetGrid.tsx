'use client';
import { Fragment } from 'react';
import { columnsOf, laptopSpan, rowSpans, type HomeLayout } from '@lifeos/shared';

type Item = HomeLayout['items'][number];

/** The empty places while customizing. `room` is the number of columns the board is drawn with. */
interface Slots { room: 'two' | 'laptop' | 'wide'; draw: (after: string, columns: number) => React.ReactNode }

// A row of widgets is one sheet, divided by thin gaps. Every width shares one page: the CSS picks the columns by the room there is.
export function WidgetGrid({ layout, render, slots }: { layout: HomeLayout; render: (item: Item) => React.ReactNode; slots?: Slots }) {
  const shown = columnsOf(layout.items).flatMap((column) => {
    const parts = column.flatMap((i) => { const content = render(i); return content ? [{ id: i.id, content }] : []; });
    return parts.length ? [{ span: column[0]!.span, small: column.length === 1 && column[0]!.style === 'small', parts }] : [];
  });
  const spans = shown.map((c) => c.span);
  const small = shown.some((c) => c.small); // two in a row on a phone
  // A slot is as wide as the narrowest widget there.
  const wide = { two: rowSpans(spans, 2, slots && 1), laptop: rowSpans(spans.map(laptopSpan), 12, slots && 4), wide: rowSpans(spans, 12, slots && 3) };
  const sizes = { ...(small && { phone: rowSpans(shown.map((c) => (c.small ? 1 : 12)), 2) }), ...wide };
  const place = (n: number) => Object.fromEntries(Object.entries(sizes).flatMap(([size, rows]) => {
    const { span, first, last } = rows[n]!;
    const [left, right] = [first, last].map((end) => (end ? 'var(--round)' : '0'));
    return [[`--${size}`, span], [`--${size}-round`, `${left} ${right} ${right} ${left}`]];
  })) as React.CSSProperties;
  return (
    <div className="widgets-room">
      <div className="widgets" data-small={small || undefined}>
        {shown.map(({ parts }, n) => {
          const gap = slots ? wide[slots.room][n]!.gap : 0;
          const last = parts.at(-1)!.id;
          return (
            <Fragment key={parts[0]!.id}>
              {parts.length === 1
                ? <div data-widget={last} style={place(n)}>{parts[0]!.content}</div>
                : <div className="widget-column" style={place(n)}>{parts.map((p) => <div key={p.id} data-widget={p.id}>{p.content}</div>)}</div>}
              {gap > 0 && <div className="slot-cell" style={{ '--two': 1, '--laptop': gap, '--wide': gap } as React.CSSProperties}>{slots!.draw(last, gap)}</div>}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
