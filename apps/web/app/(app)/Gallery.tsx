'use client';
import { Plus, X } from 'lucide-react';
import { WIDGETS, widgetOf, type HomeLayout, type WidgetId } from '@lifeos/shared';
import { Details } from '@/components/Details';
import { KeysOff } from '@/components/Keys';
import { TabPill } from '@/components/TabPill';
import { useKept } from '@/lib/kept';
import { LIBRARY, TOPICS, type Home, type WidgetStyle } from './Widgets';

const ALL = 'All';

interface Props { home: Home; items: HomeLayout['items']; onAdd: (id: WidgetId, style: string) => void; onClose: () => void }

/** The real widget, small and only to look at. */
export const Preview = ({ home, View }: { home: Home; View: WidgetStyle['View'] }) => (
  <div className="gallery-preview" inert aria-hidden><div className="w-open"><KeysOff value><View home={home} /></KeysOff></div></div>
);

/** Every widget in every style, drawn with your own data. It fills itself from LIBRARY. */
export function Gallery({ home, items, onAdd, onClose }: Props) {
  const [topic, setTopic] = useKept<string>('home.gallery', ALL);
  const onHome = (id: WidgetId, style: string) => items.filter((i) => !i.hidden && widgetOf(i.id)?.id === id && (i.style ?? LIBRARY[id].styles[0].id) === style).length;
  return (
    <Details label="Add a widget">
      <div className="gallery-head">
        <h2>Add a widget</h2>
        <button className="btn g i" aria-label="Close" onClick={onClose}><X size={16} /></button>
      </div>
      <div role="tablist" aria-label="Topic" className="pills gallery-topics"><TabPill />
        {[ALL, ...TOPICS].map((t) => <button key={t} role="tab" aria-selected={t === topic} className="pill" onClick={() => setTopic(t)}>{t}</button>)}
      </div>
      <ul className="gallery">
        {WIDGETS.filter((w) => topic === ALL || LIBRARY[w.id].topic === topic).flatMap((w) => LIBRARY[w.id].styles.map(({ id, name, about, View }) => {
          const n = onHome(w.id, id);
          return (
            <li key={`${w.id} ${id}`}>
              <Preview home={home} View={View} />
              <div className="gallery-text">
                <h3>{w.title} <span className="sub">{name}</span></h3>
                <p>{about ?? LIBRARY[w.id].about}</p>
              </div>
              <div className="gallery-add">
                <span className="sub">{n > 1 ? `${n} on Home` : n ? 'On Home' : ''}</span>
                <button className="btn" aria-label={`Add ${w.title}, ${name}`} onClick={() => onAdd(w.id, id)}><Plus size={14} /> {n ? 'Add another' : 'Add'}</button>
              </div>
            </li>
          );
        }))}
      </ul>
    </Details>
  );
}
