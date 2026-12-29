import { Node, type JSONContent } from '@tiptap/core';
import { isImage, localLink, noteTitle, splitWikilinks, typeByName } from '@lifeos/shared';

export interface LinkAttrs { raw: string; file: string | null; label: string; picture: boolean }

/** `raw` is what the file says: [[Note|words]], ![[map.png]] or ![words](map.png). `file` is null for a picture on the web. */
export function linkFrom(raw: string): LinkAttrs {
  const md = raw.match(/^!\[([^\]]*)\]\(<?([^>]*?)>?(?:\s+["'(].*)?\)$/);
  if (md) return { raw, file: localLink(md[2]!), label: md[1] || md[2]!.split('/').pop()!, picture: true };
  const [link] = splitWikilinks(raw) as [{ file: string; label: string }];
  return { raw, file: link.file, label: link.label === link.file || /^\d+(x\d+)?$/.test(link.label) ? noteTitle(link.file).replace(/^#|#\^?/g, ' ').trim() : link.label, picture: raw.startsWith('!') && isImage(typeByName(link.file.split('#')[0]!) ?? '') };
}

/** A link to another note, or a picture, shown as itself and never as its brackets. It is written back exactly as it was. */
export const NoteLink = Node.create<{ show: (file: string) => string | null }>({
  name: 'noteLink',
  group: 'inline',
  inline: true,
  atom: true,
  addOptions: () => ({ show: () => null }),
  addAttributes: () => ({ raw: { default: '' }, file: { default: null }, label: { default: '' }, picture: { default: false } }),
  parseHTML: () => [{ tag: '[data-link]', priority: 100, getAttrs: (el) => ({ ...linkFrom(el.dataset.link!) }) }],
  renderHTML({ node }) {
    const { raw, file, label, picture } = node.attrs as LinkAttrs;
    const src = picture && file ? this.options.show(file) : null;
    const width = /\|(\d+)/.exec(raw)?.[1];
    if (src) return ['img', { 'data-link': raw, src, alt: label, ...(width && { width }) }];
    return picture ? ['span', { 'data-link': raw, class: 'chip' }, `Picture: ${label}`] : ['a', { 'data-link': raw, 'data-file': file, href: '#' }, label];
  },
  renderText: ({ node }) => (node.attrs as LinkAttrs).raw,
  markdownTokenName: 'image',
  parseMarkdown: (token, h) => h.createNode('noteLink', { ...linkFrom(token.raw!) }),
});

/** Turns the [[links]] in parsed text into link nodes. Code keeps its brackets. */
export function showLinks(node: JSONContent): JSONContent {
  if (!node.content || node.type === 'codeBlock' || node.type === 'plainBlock') return node;
  return {
    ...node,
    content: node.content.flatMap((child) => {
      if (child.type !== 'text' || child.marks?.some((m) => m.type === 'code')) return [showLinks(child)];
      // Splitting on a group keeps the links, at the odd places.
      return child.text!.split(/(!?\[\[[^[\]|]+(?:\|[^[\]]+)?\]\])/)
        .flatMap((text, i): JSONContent[] => (i % 2 ? [{ type: 'noteLink', attrs: { ...linkFrom(text) }, ...(child.marks && { marks: child.marks }) }] : text ? [{ ...child, text }] : []));
    }),
  };
}

/** The other way: links become placeholders inside the text, so bold around one stays whole, and `put` writes them back untouched. */
export function hideLinks(node: JSONContent) {
  const raws: string[] = [];
  const visit = (n: JSONContent): JSONContent => (n.type === 'noteLink'
    ? { type: 'text', text: `\uE000${raws.push((n.attrs as LinkAttrs).raw) - 1}\uE001`, ...(n.marks && { marks: n.marks }) }
    : { ...n, ...(n.content && { content: joined(n.content.map(visit)) }) });
  const hidden = visit(node);
  return { hidden, put: (md: string) => md.replace(/\uE000(\d+)\uE001/g, (_, i: string) => (node.type === 'table' ? raws[Number(i)]!.replace(/\\?\|/g, '\\|') : raws[Number(i)]!)) };
}

const joined = (nodes: JSONContent[]) => nodes.reduce<JSONContent[]>((out, n) => {
  const last = out.at(-1);
  if (last?.type === 'text' && n.type === 'text' && JSON.stringify(last.marks ?? []) === JSON.stringify(n.marks ?? [])) out[out.length - 1] = { ...last, text: last.text! + n.text! };
  else out.push(n);
  return out;
}, []);
