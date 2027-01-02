'use client';
import { memo } from 'react';
import { GripVertical, Plus, X } from 'lucide-react';
import { widgetOf, type HomeLayout } from '@lifeos/shared';
import { KeysOff } from '@/components/Keys';
import { TabPill } from '@/components/TabPill';
import { useKept } from '@/lib/kept';
import { WidgetGuard } from './WidgetGuard';

/** One look of a widget, drawn with your own data. Its id is saved in people's layouts, so never change or reuse one. */
export interface LibraryStyle { id: string; name: string; about?: string; node: React.ReactNode }
/** A widget the library offers. The first style is the default. */
export interface LibraryEntry { id: string; title: string; topic: string; about: string; styles: readonly LibraryStyle[]; /** Only one fits on the page, such as an open note. */ once?: boolean }

const ALL = 'All';

interface Props {
  library: LibraryEntry[];
  items: HomeLayout['items'];
  page: string; // the page in words: Home, or this page
  goesTo: string; // where Add puts a widget, in words
  onAdd: (id: string, style: string) => void;
  onDrag: (e: React.PointerEvent<HTMLElement>, id: string, style: string) => void;
  onClose: () => void;
}

/** The real widget, only to look at. */
export const Preview = memo(function Preview({ node }: { node: React.ReactNode }) {
  return <div className="gallery-preview" inert aria-hidden><div><KeysOff value><WidgetGuard>{node || <p className="sub">Nothing to show here right now.</p>}</WidgetGuard></KeysOff></div></div>;
});

/** The panel beside the page with every widget in every style. */
export function Gallery({ library, items, page, goesTo, onAdd, onDrag, onClose }: Props) {
  const [topic, setTopic] = useKept<string>('home.gallery', ALL);
  const topics = [ALL, ...new Set(library.map((w) => w.topic))];
  const chosen = topics.includes(topic) ? topic : ALL;
  const used = (w: LibraryEntry, style: string) => items.filter((i) => !i.hidden && widgetOf(i.id)?.id === w.id && (i.style ?? w.styles[0]!.id) === style).length;
  return (
    <aside id="widget-library" tabIndex={-1} className="library" aria-label="Widget library" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <div className="library-head">
        <h2>Widget library</h2>
        <button className="btn g i" aria-label="Close" onClick={onClose}><X size={16} /></button>
        <p>Drag one onto {page}, or press Add to put it {goesTo}.</p>
        <div role="tablist" aria-label="Topic" className="pills"><TabPill />
          {topics.map((t) => <button key={t} role="tab" aria-selected={t === chosen} className="pill" onClick={() => setTopic(t)}>{t}</button>)}
        </div>
      </div>
      <ul className="gallery">
        {library.filter((w) => chosen === ALL || w.topic === chosen).flatMap((w) => w.styles.map(({ id, name, about = w.about, node }) => {
          const n = used(w, id);
          const taken = w.once && items.some((i) => !i.hidden && i.id === w.id);
          return (
            <li key={`${w.id} ${id}`} data-taken={taken || undefined} onPointerDown={(e) => { if (!taken) onDrag(e, w.id, id); }}>
              <Preview node={node} />
              <div className="gallery-text">
                <GripVertical size={15} aria-hidden />
                <h3>{w.title} {name && <span className="sub">{name}</span>}</h3>
                <button className="btn" disabled={taken} aria-label={`Add ${w.title}${name && `, ${name}`}`} onClick={() => onAdd(w.id, id)}><Plus size={14} /> Add</button>
                <p>{about}{n > 0 && <b> {n > 1 ? `${n} on ${page}` : `On ${page}`}</b>}</p>
              </div>
            </li>
          );
        }))}
      </ul>
    </aside>
  );
}
