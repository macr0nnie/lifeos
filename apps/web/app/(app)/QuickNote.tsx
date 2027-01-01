'use client';
import { useId, useState } from 'react';
import { NotebookPen } from 'lucide-react';
import { api } from '@/lib/client-api';
import { useAppSettings } from '@/lib/app-settings';
import { reviewName } from '@/lib/nav';
import { CardHead } from '@/components/CardHead';
import { sendDraft } from '@/lib/draft';
import type { Home, Widget } from './Widgets';

function QuickNote({ home }: { home: Home }) {
  const heading = useId();
  const { app } = useAppSettings();
  const [draft, setDraft] = useState('');
  const save = async (text: string) => {
    try {
      await api('/inbox', { method: 'POST', body: { id: crypto.randomUUID(), text } });
      home.say(`Saved. Sort it in ${reviewName(app)}.`);
      return true;
    } catch (e) {
      home.say(e instanceof Error ? e.message : 'That did not save');
      return false;
    }
  };
  return (
    <section className="card widget" aria-labelledby={heading}>
      <CardHead id={heading} icon={NotebookPen} color="blue" title="Quick note" />
      <form className="quick-note" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) void sendDraft(draft.trim(), setDraft, save); }}>
        <textarea aria-labelledby={heading} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Write something down" />
        <button className="btn p" disabled={!draft.trim()}>Save to inbox</button>
      </form>
    </section>
  );
}

export const quickNote: Widget = { topic: 'Notes and lists', about: 'Write something down and sort it later', styles: [{ id: 'box', name: 'Box', View: QuickNote }] };
