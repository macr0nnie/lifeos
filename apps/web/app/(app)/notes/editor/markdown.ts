import { getSchema, type JSONContent } from '@tiptap/core';
import Highlight from '@tiptap/extension-highlight';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import { MarkdownManager } from '@tiptap/markdown';
import { Node, type Node as DocNode } from '@tiptap/pm/model';
import StarterKit from '@tiptap/starter-kit';
import { marked } from 'marked';
import { Callouts } from './Callouts';
import { hideLinks, NoteLink, showLinks } from './NoteLink';
import { PlainBlock } from './PlainBlock';

// Underline has no Markdown of its own, so it is left out: a note must look the same in Obsidian.
export const extensions = [
  StarterKit.configure({ underline: false, trailingNode: false, link: { openOnClick: false, protocols: ['obsidian'] } }),
  TableKit.configure({ table: { resizable: false } }), TaskList, TaskItem.configure({ nested: true }), Highlight, PlainBlock, NoteLink, Callouts,
];
const manager = new MarkdownManager({ extensions });
const schema = getSchema(extensions);

const plain = (text: string): JSONContent => ({ type: 'plainBlock', content: text ? [{ type: 'text', text }] : [] });
// What a reader would notice: words and symbols, not spacing or which bullet was used.
const essence = (md: string) => md.replace(/^\s*[*+-] /gm, '').replace(/[\s\\*_|:-]/g, '');

// The serializer escapes what Markdown might read as formatting. Obsidian's own marks have to stay as typed.
function tidy(md: string) {
  return md.replace(/\\\[\\\[(.+?)\\\]\\\]/g, '[[$1]]').replace(/\\\[(![\w-]+|\^[^\]]+|[ x])\\\]/g, '[$1]')
    .replace(/(\w)\\_(?=\w)/g, '$1_').replace(/&lt;(?![a-z/!?])/gi, '<').replace(/&gt;/g, '>').replace(/&amp;(?!#?\w+;)/g, '&').trim();
}

export function blockToMarkdown(node: JSONContent): string {
  if (node.type === 'plainBlock') return (node.content ?? []).map((c) => c.text ?? '').join('');
  const { hidden, put } = hideLinks(node);
  const md = put(tidy(manager.serialize({ type: 'doc', content: [hidden] })));
  // Typed text that starts like a list, heading or line stays text.
  return node.type === 'paragraph' ? md.replace(/^(\s*)(?=(?:#{1,6}|[>+-])(?:\s|$)|[-=]{2,}\s*$|>)/gm, '$1\\').replace(/^(\s*\d+)(?=[.)](?:\s|$))/gm, '$1\\') : md;
}

/** A block the editor can't show without losing something (HTML, footnotes, maths) stays as its own text. */
function blockFrom(raw: string, type: string): JSONContent {
  if (type === 'html' || type === 'def') return plain(raw);
  try {
    const nodes = manager.parse(raw).content ?? [];
    if (nodes.length !== 1 || !schema.nodes[nodes[0]!.type!] || nodes[0]!.type === 'text') return plain(raw);
    const node = showLinks(nodes[0]!);
    schema.nodeFromJSON(node).check();
    return essence(blockToMarkdown(node)) === essence(raw) ? node : plain(raw);
  } catch {
    return plain(raw);
  }
}

interface Original { node: DocNode; raw: string; gap: string }
export interface OpenNote { content: JSONContent; toMarkdown: (doc: DocNode) => string }

/**
 * Opens a note for editing. Blocks that are not touched are written back exactly as they were, so opening or editing a note
 * never reformats the rest of it.
 */
export function openNote(source: string): OpenNote {
  const crlf = source.includes('\r\n');
  const text = source.replace(/\r\n/g, '\n');
  const head = text.match(/^\uFEFF?(?:---\n(?:[\s\S]*?\n)?---[ \t]*(?:\n|$))?\n*/)![0];
  const originals: Original[] = [];
  for (const token of marked.lexer(text.slice(head.length))) {
    const raw = token.raw.replace(/\n+$/, '');
    const gap = token.raw.slice(raw.length);
    if (raw.trim()) originals.push({ node: Node.fromJSON(schema, blockFrom(raw, token.type)), raw, gap });
    else if (originals.length) originals.at(-1)!.gap += token.raw;
  }
  // The lexer changes a few characters of its own (tabs in lists); a note it can't give back whole is edited as plain text.
  if (head + originals.map((o) => o.raw + o.gap).join('') !== text) {
    originals.splice(0, originals.length, { node: Node.fromJSON(schema, plain(text.slice(head.length))), raw: text.slice(head.length), gap: '' });
  }
  const end = originals.at(-1)?.gap ?? '';
  return {
    content: { type: 'doc', content: originals.length ? originals.map((o) => o.node.toJSON() as JSONContent) : [{ type: 'paragraph' }] },
    toMarkdown(doc) {
      let at = 0;
      let out = '';
      let gap = '';
      doc.forEach((node) => {
        const json = node.toJSON() as JSONContent;
        // Blocks keep their order, so the match is nearly always the next one along.
        let i = originals.findIndex((o, n) => n >= at && same(o.node, json));
        if (i < 0) i = originals.findIndex((o) => same(o.node, json));
        const raw = i < 0 ? blockToMarkdown(json) : originals[i]!.raw;
        if (!raw) return;
        out += (out && (gap || '\n\n')) + raw;
        gap = i < 0 || i === originals.length - 1 ? '' : originals[i]!.gap;
        if (i >= 0) at = i + 1;
      });
      const result = head + out + (out ? end : '');
      return crlf ? result.replace(/\n/g, '\r\n') : result;
    },
  };
}

const cache = new WeakMap<DocNode, string>();
function same(node: DocNode, json: JSONContent) {
  if (!cache.has(node)) cache.set(node, JSON.stringify(node.toJSON()));
  return cache.get(node) === JSON.stringify(json);
}
