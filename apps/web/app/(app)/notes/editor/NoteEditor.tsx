'use client';
import { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { Placeholder } from '@tiptap/extensions';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import {
  Bold, Code, Heading1, Heading2, Heading3, Highlighter, Italic, Link as LinkIcon, List, ListChecks, ListOrdered, Minus, Quote, Redo2, SquareCode, Strikethrough, Table, Type, Undo2, type LucideIcon,
} from 'lucide-react';
import { extensions, openNote } from './markdown';
import './editor.css';

interface Tool { name: string; icon: LucideIcon; run: (e: Editor) => void; on?: (e: Editor) => boolean }
const BLOCKS: Tool[] = [
  { name: 'Text', icon: Type, run: (e) => e.chain().focus().clearNodes().run() },
  { name: 'Heading 1', icon: Heading1, run: (e) => e.chain().focus().toggleHeading({ level: 1 }).run(), on: (e) => e.isActive('heading', { level: 1 }) },
  { name: 'Heading 2', icon: Heading2, run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(), on: (e) => e.isActive('heading', { level: 2 }) },
  { name: 'Heading 3', icon: Heading3, run: (e) => e.chain().focus().toggleHeading({ level: 3 }).run(), on: (e) => e.isActive('heading', { level: 3 }) },
  { name: 'Bulleted list', icon: List, run: (e) => e.chain().focus().toggleBulletList().run(), on: (e) => e.isActive('bulletList') },
  { name: 'Numbered list', icon: ListOrdered, run: (e) => e.chain().focus().toggleOrderedList().run(), on: (e) => e.isActive('orderedList') },
  { name: 'Checklist', icon: ListChecks, run: (e) => e.chain().focus().toggleTaskList().run(), on: (e) => e.isActive('taskList') },
  { name: 'Quote', icon: Quote, run: (e) => e.chain().focus().toggleBlockquote().run(), on: (e) => e.isActive('blockquote') },
  { name: 'Table', icon: Table, run: (e) => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
  { name: 'Code block', icon: SquareCode, run: (e) => e.chain().focus().toggleCodeBlock().run(), on: (e) => e.isActive('codeBlock') },
  { name: 'Divider', icon: Minus, run: (e) => e.chain().focus().setHorizontalRule().run() },
];
const MARKS: Tool[] = [
  { name: 'Bold', icon: Bold, run: (e) => e.chain().focus().toggleBold().run(), on: (e) => e.isActive('bold') },
  { name: 'Italic', icon: Italic, run: (e) => e.chain().focus().toggleItalic().run(), on: (e) => e.isActive('italic') },
  { name: 'Strikethrough', icon: Strikethrough, run: (e) => e.chain().focus().toggleStrike().run(), on: (e) => e.isActive('strike') },
  { name: 'Highlight', icon: Highlighter, run: (e) => e.chain().focus().toggleHighlight().run(), on: (e) => e.isActive('highlight') },
  { name: 'Code', icon: Code, run: (e) => e.chain().focus().toggleCode().run(), on: (e) => e.isActive('code') },
];
const TABLE: [string, (e: Editor) => void][] = [
  ['Add row', (e) => e.chain().focus().addRowAfter().run()],
  ['Add column', (e) => e.chain().focus().addColumnAfter().run()],
  ['Delete row', (e) => e.chain().focus().deleteRow().run()],
  ['Delete column', (e) => e.chain().focus().deleteColumn().run()],
  ['Delete table', (e) => e.chain().focus().deleteTable().run()],
];
const all = [...extensions, Placeholder.configure({ placeholder: 'Write, or type / for headings, lists and tables' })];

/** Edits Markdown as rich text. `round` goes up when the text changed somewhere else and has to be shown again. */
export function NoteEditor({ text, round, label, onChange }: { text: string; round: number; label: string; onChange: (text: string) => void }) {
  const [first] = useState(() => openNote(text));
  const note = useRef(first);
  const shown = useRef(round);
  const change = useRef(onChange);
  const keysRef = useRef<((key: string) => boolean) | null>(null);
  useEffect(() => { change.current = onChange; });
  const editor = useEditor({
    extensions: all,
    content: first.content,
    immediatelyRender: false,
    editorProps: { attributes: { 'aria-label': label, class: 'note-text' }, handleKeyDown: (_, e) => keysRef.current?.(e.key) ?? false },
    onUpdate: ({ editor: e }) => change.current(note.current.toMarkdown(e.state.doc)),
  });

  useEffect(() => {
    if (!editor || shown.current === round) return;
    shown.current = round;
    note.current = openNote(text);
    const { from, to } = editor.state.selection;
    editor.commands.setContent(note.current.content, { emitUpdate: false });
    const end = editor.state.doc.content.size;
    editor.commands.setTextSelection({ from: Math.min(from, end), to: Math.min(to, end) });
  }, [editor, round, text]);

  if (!editor) return <p className="sub">Loading…</p>;
  return (
    <div className="note-editor">
      <Toolbar editor={editor} />
      <EditorContent editor={editor} />
      <SlashMenu editor={editor} keysRef={keysRef} />
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const [url, setUrl] = useState<string | null>(null);
  const now = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      on: [...BLOCKS, ...MARKS].filter((t) => t.on?.(e)).map((t) => t.name).join(), link: (e.getAttributes('link').href as string | undefined) ?? null,
      table: e.isActive('table'), undo: e.can().undo(), redo: e.can().redo(), words: e.state.doc.textBetween(0, e.state.doc.content.size, ' ', ' ').split(/\s+/).filter(Boolean).length,
    }),
  });
  const on = now.on.split(',');
  const button = (t: Tool) => <button key={t.name} type="button" className="btn g sm icon" aria-label={t.name} title={t.name} aria-pressed={t.on ? on.includes(t.name) : undefined} onMouseDown={(e) => e.preventDefault()} onClick={() => t.run(editor)}><t.icon size={15} /></button>;
  const saveLink = (e: React.FormEvent) => {
    e.preventDefault();
    const href = url!.trim() && !/^[a-z][a-z\d+.-]*:/i.test(url!.trim()) ? `https://${url!.trim()}` : url!.trim();
    const chain = editor.chain().focus().extendMarkRange('link');
    if (!href) chain.unsetLink().run();
    else if (editor.state.selection.empty && !now.link) chain.insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run();
    else chain.setLink({ href }).run();
    setUrl(null);
  };
  return (
    <div className="note-tools">
      <div role="toolbar" aria-label="Formatting">
        {BLOCKS.slice(0, 4).map(button)}<i />
        {MARKS.map(button)}
        <button type="button" className="btn g sm icon" aria-label="Link" title="Link" aria-pressed={!!now.link} onClick={() => setUrl(url === null ? now.link ?? '' : null)}><LinkIcon size={15} /></button><i />
        {BLOCKS.slice(4).map(button)}<i />
        <button type="button" className="btn g sm icon" aria-label="Undo typing" title="Undo" disabled={!now.undo} onClick={() => editor.chain().focus().undo().run()}><Undo2 size={15} /></button>
        <button type="button" className="btn g sm icon" aria-label="Redo typing" title="Redo" disabled={!now.redo} onClick={() => editor.chain().focus().redo().run()}><Redo2 size={15} /></button>
        <span className="sub">{now.words} {now.words === 1 ? 'word' : 'words'}</span>
      </div>
      {url !== null && (
        <form onSubmit={saveLink} onKeyDown={(e) => { if (e.key === 'Escape') { setUrl(null); editor.commands.focus(); } }}>
          <input className="field" autoFocus aria-label="Link address" placeholder="Paste a link" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button className="btn sm" type="submit">{url.trim() || !now.link ? 'Set link' : 'Remove link'}</button>
          {now.link && <a className="btn g sm" href={now.link} target="_blank" rel="noreferrer noopener">Open link</a>}
        </form>
      )}
      {now.table && <div role="group" aria-label="Table">{TABLE.map(([name, run]) => <button key={name} type="button" className="btn g sm" onMouseDown={(e) => e.preventDefault()} onClick={() => run(editor)}>{name}</button>)}</div>}
    </div>
  );
}

/** Typing / on an empty line lists the blocks; more letters narrow it down. */
function SlashMenu({ editor, keysRef }: { editor: Editor; keysRef: React.RefObject<((key: string) => boolean) | null> }) {
  const [at, setAt] = useState(0);
  const [closed, setClosed] = useState<string | null>(null);
  const word = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const { $from, empty } = e.state.selection;
      const typed = $from.parent.textContent;
      return e.isFocused && empty && $from.parent.type.name === 'paragraph' && /^\/[\w ]{0,20}$/.test(typed) ? typed.slice(1).toLowerCase() : null;
    },
  });
  const found = word === null || word === closed ? [] : BLOCKS.filter((b) => b.name.toLowerCase().includes(word));
  const pick = (tool: Tool) => {
    const { $from } = editor.state.selection;
    editor.chain().focus().deleteRange({ from: $from.start(), to: $from.end() }).run();
    tool.run(editor);
    setAt(0);
  };
  const active = Math.min(at, found.length - 1);
  useEffect(() => {
    keysRef.current = !found.length ? null : (key) => {
      if (key === 'ArrowDown' || key === 'ArrowUp') setAt((active + (key === 'ArrowDown' ? 1 : found.length - 1)) % found.length);
      else if (key === 'Enter') pick(found[active]!);
      else if (key === 'Escape') setClosed(word);
      else return false;
      return true;
    };
    return () => { keysRef.current = null; };
  });
  if (!found.length) return null;
  const box = editor.view.dom.parentElement!.parentElement!.getBoundingClientRect();
  const caret = editor.view.coordsAtPos(editor.state.selection.from);
  return (
    <div className="slash" role="listbox" aria-label="Insert" style={{ left: caret.left - box.left, top: caret.bottom - box.top + 4 }}>
      {found.map((b, i) => <button key={b.name} type="button" role="option" aria-selected={i === active} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(b)}><b.icon size={15} aria-hidden /> {b.name}</button>)}
    </div>
  );
}
