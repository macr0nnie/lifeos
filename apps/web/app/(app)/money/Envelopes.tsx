'use client';
import { useState } from 'react';
import { Pencil, Plus, Trash2, Wallet } from 'lucide-react';
import { formatMoney, paceCents, type Envelope } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { useHold } from '@/lib/motion';
import { removeLater } from '@/lib/undo';
import { Roll } from '@/components/Roll';
import { ColorField, EnvelopeIco } from './bits';
import { amountBox, cents, COLORS, plain, type Month, type Section } from './types';

const IDEAS = ['Groceries', 'Rent and bills', 'Transport', 'Eating out', 'Fun', 'Health'];

export function Envelopes({ month, filter, show, ...s }: Section & { month: Month; filter: string; show: (filter: string) => void }) {
  const { data } = s;
  const [editing, setEditing] = useState<string | null>(null); // an envelope's id, or `new:` and a first name
  const shown = data.envelopes.filter((e) => month.current || e.limitCents > 0 || month.spentIn(e.id) > 0 || editing === e.id);
  const hidden = data.envelopes.filter((e) => !shown.includes(e));
  const ideas = IDEAS.filter((n) => !data.envelopes.some((e) => e.name.toLowerCase() === n.toLowerCase()));
  const close = () => setEditing(null);

  return (
    <section className="card" aria-labelledby="h-env">
      <div className="w-head"><Wallet size={16} aria-hidden /><h2 id="h-env">{month.name} budget</h2>
        <span className="sub">{data.envelopes.length ? `${formatMoney(month.spent)} of ${formatMoney(month.budget)} spent` : 'one envelope for each kind of spending'}</span></div>
      <div className="env-list">
        {shown.map((e) => editing === e.id ? <EnvelopeForm key={`${e.id} ${month.first}`} envelope={e} month={month} close={close} {...s} /> : (
          <Row key={e.id} e={e} month={month} at={data.at} pressed={filter === e.id} onShow={() => show(filter === e.id ? 'all' : e.id)} onEdit={() => setEditing(e.id)} />
        ))}
        {editing?.startsWith('new:') ? <EnvelopeForm key={editing} name={editing.slice(4)} month={month} close={close} {...s} />
          : <button className="env-add" onClick={() => setEditing('new:')}><Plus size={16} aria-hidden />New envelope</button>}
      </div>
      {data.envelopes.length < 3 && !editing && (
        <div className="pills" role="group" aria-label="Envelope ideas"><span className="sub again">Ideas</span>{ideas.map((n) => <button key={n} className="pill" onClick={() => setEditing(`new:${n}`)}><Plus size={12} aria-hidden />{n}</button>)}</div>
      )}
      {hidden.length > 0 && <div className="pills"><span className="sub again">No {month.name} limit</span>{hidden.map((e) => <button key={e.id} className="pill" onClick={() => setEditing(e.id)}>{e.name}</button>)}</div>}
    </section>
  );
}

function Row({ e, month, at, pressed, onShow, onEdit }: { e: Envelope; month: Month; at: string; pressed: boolean; onShow: () => void; onEdit: () => void }) {
  const spent = month.spentIn(e.id);
  const left = e.limitCents - spent;
  const pace = left < 0 ? 'over the limit' : month.current && e.limitCents ? (spent > paceCents(e.limitCents, at) ? 'ahead of an even pace' : 'on pace') : '';
  return (
    <div className="env-row" data-envelope={e.id} data-on={pressed || undefined}>
      <button className="env-open" aria-pressed={pressed} onClick={onShow}>
        <EnvelopeIco name={e.name} color={e.color} />
        <span className="env-body">
          <span className="env-line"><b>{e.name}</b><span><Roll value={spent} text={formatMoney(spent)} /> <span className="sub">/ {formatMoney(e.limitCents)}</span></span></span>
          <span className="bar"><i style={{ width: `${Math.min(1, spent / Math.max(1, e.limitCents)) * 100}%`, background: left < 0 ? 'var(--red)' : `var(--${e.color})` }} /></span>
          <span className="sub">{formatMoney(Math.abs(left))} {left < 0 ? '' : 'left'}{pace && left >= 0 && ' · '}{pace}</span>
        </span>
      </button>
      <button className="btn g i" aria-label={`Edit ${e.name}`} onClick={onEdit}><Pencil size={14} /></button>
    </div>
  );
}

// Adds an envelope, or changes one in place: its name, and its limit from this month on.
function EnvelopeForm({ envelope: e, name: firstName = '', month, close, data, patch, run }: Section & { envelope?: Envelope; name?: string; month: Month; close: () => void }) {
  const [name, setName] = useState(e?.name ?? firstName);
  const [limit, setLimit] = useState(e ? plain(e.limitCents) : '');
  const step = (n: number) => setLimit((v) => plain(Math.max(0, (cents(v || '0') || 0) + n)));
  const less = useHold(() => step(-1000));
  const more = useHold(() => step(1000));
  // The average of the two months before, to the nearest $5.
  const past = e ? data.transactions.filter((t) => t.envelopeId === e.id && t.amountCents > 0 && t.date < month.first) : [];
  const usual = Math.round(past.reduce((s, t) => s + t.amountCents, 0) / Math.max(1, new Set(past.map((t) => t.date.slice(0, 7))).size) / 500) * 500;

  const save = (color: string) => run(async () => {
    const limitCents = cents(limit || '0');
    if (!name.trim() || !Number.isFinite(limitCents) || limitCents < 0) return;
    if (!e) {
      const row = await api<Envelope>('/envelopes', { method: 'POST', body: { id: crypto.randomUUID(), name: name.trim(), limitCents, month: month.first, color: COLORS[data.envelopes.length % COLORS.length] } });
      patch((d) => ({ envelopes: [...d.envelopes, row] }));
      return close();
    }
    if (name.trim() !== e.name || color !== e.color) await api(`/envelopes/${e.id}`, { method: 'PATCH', body: { name: name.trim(), color } });
    if (limitCents !== e.limitCents) await api(`/envelopes/${e.id}/limits/${month.first}`, { method: 'PUT', body: { limitCents } });
    patch((d) => ({ envelopes: d.envelopes.map((x) => (x.id === e.id ? { ...x, name: name.trim(), color, limitCents } : x)) }));
    close();
  });
  // The server also drops the envelope's word rules and unfiles its spending; undo puts those back too.
  const remove = () => {
    const rules = data.rules.filter((r) => r.envelopeId === e!.id);
    const filed = data.transactions.filter((t) => t.envelopeId === e!.id).map((t) => t.id);
    close();
    removeLater(`envelope ${e!.name} from every month`,
      () => patch((d) => ({ envelopes: d.envelopes.filter((x) => x.id !== e!.id), rules: d.rules.filter((r) => r.envelopeId !== e!.id), transactions: d.transactions.map((t) => (t.envelopeId === e!.id ? { ...t, envelopeId: null } : t)) })),
      () => patch((d) => ({ envelopes: [...d.envelopes.filter((x) => x.id !== e!.id), e!], rules: [...d.rules.filter((r) => r.envelopeId !== e!.id), ...rules], transactions: d.transactions.map((t) => (filed.includes(t.id) ? { ...t, envelopeId: e!.id } : t)) })),
      () => api(`/envelopes/${e!.id}`, { method: 'DELETE' }));
  };

  return (
    <form className="env-form" aria-label={e ? `Edit ${e.name}` : 'New envelope'} onKeyDown={(k) => { if (k.key === 'Escape') close(); }} onSubmit={(ev) => { ev.preventDefault(); void save(String(new FormData(ev.currentTarget).get('color'))); }}>
      <label><span className="sr-only">Envelope name</span><input className="field" required maxLength={40} autoFocus={!e && !firstName} value={name} onChange={(ev) => setName(ev.target.value)} placeholder="Name, e.g. Groceries" /></label>
      <div className="stepper">
        <button type="button" aria-label="10 less" {...less}>−</button>
        <label style={{ flex: 1 }}><span className="sr-only">Monthly limit</span><input className="field m" autoFocus={!!e || !!firstName} {...amountBox('')} value={limit} onChange={(ev) => setLimit(ev.target.value)} onFocus={(ev) => ev.target.select()} placeholder="300" /></label>
        <button type="button" aria-label="10 more" {...more}>+</button>
      </div>
      {usual > 0 && usual !== cents(limit || '0') && <button type="button" className="pill" onClick={() => setLimit(plain(usual))}>Usually {formatMoney(usual)}</button>}
      <span className="sub">From {month.name} on. 0 stops it.</span>
      {e && <ColorField value={e.color} />}
      <span style={{ display: 'flex', gap: 6 }}>
        <button className="btn p sm" type="submit">Save</button><button className="btn g sm" type="button" onClick={close}>Cancel</button>
        {e && <button className="btn g icon sm" type="button" style={{ marginLeft: 'auto' }} aria-label={`Delete ${e.name} from every month`} onClick={remove}><Trash2 size={14} /></button>}
      </span>
    </form>
  );
}
