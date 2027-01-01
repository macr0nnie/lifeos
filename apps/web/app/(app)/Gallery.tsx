'use client';
import { memo } from 'react';
import { GripVertical, Plus, X } from 'lucide-react';
import { WIDGETS, widgetOf, type HomeLayout, type WidgetId } from '@lifeos/shared';
import { KeysOff } from '@/components/Keys';
import { TabPill } from '@/components/TabPill';
import { useKept } from '@/lib/kept';
import { WidgetGuard } from './WidgetGuard';
import { LIBRARY, TOPICS, type Home, type WidgetStyle } from './Widgets';

const ALL = 'All';

interface Props {
  home: Home;
  items: HomeLayout['items'];
  goesTo: string; // where Add puts a widget, in words
  onAdd: (id: WidgetId, style: string) => void;
  onDrag: (e: React.PointerEvent<HTMLElement>, id: WidgetId, style: string) => void;
  onClose: () => void;
}

/** The real widget, only to look at. */
export const Preview = memo(function Preview({ home, View }: { home: Home; View: WidgetStyle['View'] }) {
  return <div className="gallery-preview" inert aria-hidden><div className="w-open"><KeysOff value><WidgetGuard><View home={home} /></WidgetGuard></KeysOff></div></div>;
});

/** The panel beside Home with every widget in every style, drawn with your own data. It fills itself from LIBRARY. */
export function Gallery({ home, items, goesTo, onAdd, onDrag, onClose }: Props) {
  const [topic, setTopic] = useKept<string>('home.gallery', ALL);
  const onHome = (id: WidgetId, style: string) => items.filter((i) => !i.hidden && widgetOf(i.id)?.id === id && (i.style ?? LIBRARY[id].styles[0].id) === style).length;
  return (
    <aside id="widget-library" tabIndex={-1} className="library" aria-label="Widget library" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <div className="library-head">
        <h2>Widget library</h2>
        <button className="btn g i" aria-label="Close" onClick={onClose}><X size={16} /></button>
        <p>Drag one onto Home, or press Add to put it {goesTo}.</p>
        <div role="tablist" aria-label="Topic" className="pills"><TabPill />
          {[ALL, ...TOPICS].map((t) => <button key={t} role="tab" aria-selected={t === topic} className="pill" onClick={() => setTopic(t)}>{t}</button>)}
        </div>
      </div>
      <ul className="gallery">
        {WIDGETS.filter((w) => topic === ALL || LIBRARY[w.id].topic === topic).flatMap((w) => LIBRARY[w.id].styles.map(({ id, name, about, View }) => {
          const n = onHome(w.id, id);
          return (
            <li key={`${w.id} ${id}`} onPointerDown={(e) => onDrag(e, w.id, id)}>
              <Preview home={home} View={View} />
              <div className="gallery-text">
                <GripVertical size={15} aria-hidden />
                <h3>{w.title} <span className="sub">{name}</span></h3>
                <button className="btn" aria-label={`Add ${w.title}, ${name}`} onClick={() => onAdd(w.id, id)}><Plus size={14} /> Add</button>
                <p>{about ?? LIBRARY[w.id].about}{n > 0 && <b> {n > 1 ? `${n} on Home` : 'On Home'}</b>}</p>
              </div>
            </li>
          );
        }))}
      </ul>
    </aside>
  );
}
