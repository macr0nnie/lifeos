'use client';
import { useEffect, useState } from 'react';
import Markdown, { defaultUrlTransform } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { obsidianUrl, splitWikilinks, withoutFrontmatter, type VaultNote } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import './notes.css';

interface Node { type: string; value?: string; url?: string; children?: Node[] }

// Works on parsed text only, so [[brackets]] inside code stay as they are.
function wikilinks({ vault }: { vault: string }) {
  const visit = (node: Node) => {
    node.children = node.children?.flatMap((child) => {
      if (child.type !== 'text') { visit(child); return [child]; }
      return splitWikilinks(child.value!).map((p): Node => (typeof p === 'string'
        ? { type: 'text', value: p }
        : { type: 'link', url: obsidianUrl(vault, p.file), children: [{ type: 'text', value: p.label }] }));
    });
  };
  return visit;
}

function safeUrl(url: string, vault: string) {
  if (/^obsidian:\/\/open\/?\?/i.test(url)) return url;
  if (url.startsWith('#') || /^[a-z][a-z\d+.-]*:|^\/\//i.test(url)) return defaultUrlTransform(url);
  // A relative link points at another file in the vault. Obsidian finds it by name; the URL is already encoded.
  return `obsidian://open?vault=${encodeURIComponent(vault)}&file=${url.split('#')[0]!.split('/').pop()!.replace(/&/g, '%26')}`;
}

/** One vault note, rendered. react-markdown never turns HTML in a note into real HTML. */
export function VaultNoteView({ path, vault }: { path: string; vault: string }) {
  const [note, setNote] = useState<{ key: string; body?: string; error?: string } | null>(null);
  const key = `${vault}/${path}`;
  useEffect(() => {
    let live = true;
    api<VaultNote>(`/vault/note?${new URLSearchParams({ path, vault })}`).then(
      (n) => live && setNote({ key, body: withoutFrontmatter(n.body) }),
      (e: Error) => live && setNote({ key, error: e.message }),
    );
    return () => { live = false; };
  }, [key, path, vault]);

  if (note?.key !== key) return <p className="sub">Loading…</p>;
  if (note.error) return <p className="sub" role="alert">{note.error}</p>;
  if (!note.body?.trim()) return <p className="sub">This note is empty.</p>;
  return (
    <div className="vault-note">
      <Markdown remarkPlugins={[remarkGfm, [wikilinks, { vault }]]} urlTransform={(url) => safeUrl(url, vault)}
        components={{
          a: ({ href, children }) => (/^https?:/i.test(href ?? '') ? <a href={href} target="_blank" rel="noreferrer noopener">{children}</a> : <a href={href}>{children}</a>),
          // shortcut: images show as their name; serve vault images through the API if notes need them.
          img: ({ alt }) => <span className="chip">Image{alt ? `: ${alt}` : ''}</span>,
        }}>
        {note.body}
      </Markdown>
    </div>
  );
}
