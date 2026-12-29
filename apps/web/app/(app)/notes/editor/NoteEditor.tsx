'use client';
import { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { Placeholder } from '@tiptap/extensions';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import {
  BetweenHorizontalStart, BetweenVerticalStart, Bold, ChevronDown, FileSymlink, FileText, Heading1, Heading2, Heading3, Highlighter, Image as ImageIcon, Italic, Link as LinkIcon, List, ListChecks, ListOrdered, Minus, Plus, Quote, Redo2, SquareCode, Strikethrough, Table, Trash2, Type, Undo2, type LucideIcon,
} from 'lucide-react';
import { localLink, noteTitle, obsidianNote, searchWords } from '@lifeos/shared';
import { extensions, openNote } from './markdown';
import { linkFrom, NoteLink } from './NoteLink';
import './editor.css';

interface Tool { name: string; icon: LucideIcon; run: (e: Editor) => void; on?: (e: Editor) => boolean }
const STYLES: Tool[] = [
  { name: 'Text', icon: Type, run: (e) => e.chain().focus().clearNodes().run() },
  { name: 'Big heading', icon: Heading1, run: (e) => e.chain().focus().toggleHeading({ level: 1 }).run(), on: (e) => e.isActive('heading', { level: 1 }) },
  { name: 'Heading', icon: Heading2, run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(), on: (e) => e.isActive('heading', { level: 2 }) },
  { name: 'Small heading', icon: Heading3, run: (e) => e.chain().focus().toggleHeading({ level: 3 }).run(), on: (e) => e.isActive('heading', { level: 3 }) },
  { name: 'Checklist', icon: ListChecks, run: (e) => e.chain().focus().toggleTaskList().run(), on: (e) => e.isActive('taskList') },
  { name: 'Bulleted list', icon: List, run: (e) => e.chain().focus().toggleBulletList().run(), on: (e) => e.isActive('bulletList') },
  { name: 'Numbered list', icon: ListOrdered, run: (e) => e.chain().focus().toggleOrderedList().run(), on: (e) => e.isActive('orderedList') },
  { name: 'Quote', icon: Quote, run: (e) => e.chain().focus().toggleBlockquote().run(), on: (e) => e.isActive('blockquote') },
];
const INSERTS: Tool[] = [
  { name: 'Table', icon: Table, run: (e) => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
  { name: 'Divider', icon: Minus, run: (e) => e.chain().focus().setHorizontalRule().run() },
  { name: 'Code', icon: SquareCode, run: (e) => e.chain().focus().toggleCodeBlock().run() },
];
const MARKS: Tool[] = [
  { name: 'Bold', icon: Bold, run: (e) => e.chain().focus().toggleBold().run(), on: (e) => e.isActive('bold') },
  { name: 'Italic', icon: Italic, run: (e) => e.chain().focus().toggleItalic().run(), on: (e) => e.isActive('italic') },
  { name: 'Strikethrough', icon: Strikethrough, run: (e) => e.chain().focus().toggleStrike().run(), on: (e) => e.isActive('strike') },
  { name: 'Highlight', icon: Highlighter, run: (e) => e.chain().focus().toggleHighlight().run(), on: (e) => e.isActive('highlight') },
];
const TABLE: Tool[] = [
  { name: 'Add row', icon: BetweenHorizontalStart, run: (e) => e.chain().focus().addRowAfter().run() },
  { name: 'Add column', icon: BetweenVerticalStart, run: (e) => e.chain().focus().addColumnAfter().run() },
  { name: 'Delete row', icon: Trash2, run: (e) => e.chain().focus().deleteRow().run() },
  { name: 'Delete column', icon: Trash2, run: (e) => e.chain().focus().deleteColumn().run() },
  { name: 'Delete table', icon: Trash2, run: (e) => e.chain().focus().deleteTable().run() },
];

/** What a note can link to and show. `add` stores a picture and gives the text that shows it, or null when that failed. */
export interface NoteLinks { notes: string[]; show: (file: string) => string | null; open: (file: string) => void; to: (path: string) => string; add: (picture: File) => Promise<string | null> }
function insert(e: Editor, raw: string) {
  e.view.focus(); // the focus command waits a frame, and letters typed in that time would be lost
  e.chain().insertContent({ type: 'noteLink', attrs: { ...linkFrom(raw) } }).run();
}

const withPictures = (show: NoteLinks['show']) => [...extensions.map((x) => (x === NoteLink ? NoteLink.configure({ show }) : x)), Placeholder.configure({ placeholder: 'Start writing' })];

/** Edits Markdown as rich text. `round` goes up when the text changed somewhere else and has to be shown again. */
export function NoteEditor({ text, round, label, onChange, links = null }: { text: string; round: number; label: string; onChange: (text: string) => void; links?: NoteLinks | null }) {
  const [first] = useState(() => openNote(text));
  const note = useRef(first);
  const shown = useRef(round);
  const change = useRef(onChange);
  const linksRef = useRef(links);
  const [all] = useState(() => withPictures(links?.show ?? (() => null)));
  const [asking, setAsking] = useState<'web' | 'note' | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const keysRef = useRef<((key: string) => boolean) | null>(null);
  useEffect(() => { change.current = onChange; linksRef.current = links; });
  const editorRef = useRef<Editor | null>(null);
  const addPictures = (files?: FileList | null) => {
    const pictures = [...(files ?? [])].filter((f) => f.type.startsWith('image/'));
    if (!pictures.length || !linksRef.current) return false;
    void (async () => { for (const f of pictures) { const raw = await linksRef.current!.add(f); if (raw) insert(editorRef.current!, raw); } })();
    return true;
  };
  const follow = (el: HTMLElement) => {
    const a = el.closest('a');
    if (!a) return false;
    const href = a.getAttribute('href') ?? '';
    const file = a.dataset.file ?? obsidianNote(href)?.path ?? localLink(href);
    if (file) linksRef.current?.open(file); else window.open(href, '_blank', 'noopener,noreferrer');
    return true;
  };
  const editor = useEditor({
    extensions: all,
    content: first.content,
    immediatelyRender: false,
    editorProps: { attributes: { 'aria-label': label, class: 'note-text' }, handleKeyDown: (_, e) => keysRef.current?.(e.key) ?? false,
      handleClick: (_, __, e) => follow(e.target as HTMLElement),
      handlePaste: (_, e) => addPictures(e.clipboardData?.files),
      handleDrop: (_, e) => addPictures(e.dataTransfer?.files),
    },
    onUpdate: ({ editor: e }) => change.current(note.current.toMarkdown(e.state.doc)),
  });

  useEffect(() => { editorRef.current = editor; }, [editor]);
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
  const inserts: Tool[] = [
    ...(links ? [{ name: 'Link to a note', icon: FileSymlink, run: () => setAsking('note') }, { name: 'Picture', icon: ImageIcon, run: () => fileRef.current!.click() }] : []),
    ...INSERTS,
  ];
  return (
    <div className="note-editor">
      <Toolbar editor={editor} inserts={inserts} asking={asking} ask={setAsking} links={links} />
      <EditorContent editor={editor} />
      <SlashMenu editor={editor} keysRef={keysRef} tools={[...STYLES, ...inserts]} />
      <input ref={fileRef} type="file" accept=".png,.jpg,.jpeg,.gif,.webp" hidden aria-label="Choose a picture" onChange={(e) => { addPictures(e.target.files); e.target.value = ''; }} />
    </div>
  );
}

function Toolbar({ editor, inserts, asking, ask, links }: { editor: Editor; inserts: Tool[]; asking: 'web' | 'note' | null; ask: (what: 'web' | 'note' | null) => void; links: NoteLinks | null }) {
  const now = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      on: MARKS.filter((t) => t.on!(e)).map((t) => t.name).join(), style: STYLES.findLast((t) => t.on?.(e))?.name ?? 'Text', link: (e.getAttributes('link').href as string | undefined) ?? null,
      table: e.isActive('table'), undo: e.can().undo(), redo: e.can().redo(),
    }),
  });
  const on = now.on.split(',');
  return (
    <div className="note-tools">
      <div role="toolbar" aria-label="Formatting">
        <Menu label="Text style" shown={now.style} tools={STYLES} editor={editor} current={now.style} />
        <i />
        {MARKS.map((t) => <button key={t.name} type="button" className="btn g sm icon" aria-label={t.name} title={t.name} aria-pressed={on.includes(t.name)} onMouseDown={(e) => e.preventDefault()} onClick={() => t.run(editor)}><t.icon size={15} /></button>)}
        <button type="button" className="btn g sm icon" aria-label="Link" title="Link" aria-pressed={!!now.link} onClick={() => ask(asking === 'web' ? null : 'web')}><LinkIcon size={15} /></button>
        <i />
        <Menu label="Add" shown={<><Plus size={14} aria-hidden /> Add</>} tools={inserts} editor={editor} />
        {now.table && <Menu label="Table" shown="Table" tools={TABLE} editor={editor} />}
        <span className="note-undo">
          <button type="button" className="btn g sm icon" aria-label="Undo typing" title="Undo" disabled={!now.undo} onClick={() => editor.chain().focus().undo().run()}><Undo2 size={15} /></button>
          <button type="button" className="btn g sm icon" aria-label="Redo typing" title="Redo" disabled={!now.redo} onClick={() => editor.chain().focus().redo().run()}><Redo2 size={15} /></button>
        </span>
      </div>
      {asking === 'web' && <WebLink key={now.link} editor={editor} link={now.link} close={() => ask(null)} />}
      {asking === 'note' && links && <PickNote notes={links.notes} close={() => { ask(null); editor.commands.focus(); }} pick={(path) => { ask(null); insert(editor, links.to(path)); }} />}
    </div>
  );
}

/** A named list of choices under its button. Picking one keeps the place in the text. */
function Menu({ label, shown, tools, editor, current }: { label: string; shown: React.ReactNode; tools: Tool[]; editor: Editor; current?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', escape); };
  }, [open]);
  return (
    <div ref={box} className="note-menu">
      <button type="button" className="btn g sm" aria-label={label} aria-haspopup="menu" aria-expanded={open} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen(!open)}>{shown}<ChevronDown size={13} aria-hidden /></button>
      {open && (
        <div role="menu" aria-label={label} className="slash">
          {tools.map((t) => <button key={t.name} type="button" role={current ? 'menuitemradio' : 'menuitem'} aria-checked={current ? t.name === current : undefined} data-style={t.name} onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); t.run(editor); }}><t.icon size={15} aria-hidden /> {t.name}</button>)}
        </div>
      )}
    </div>
  );
}

function WebLink({ editor, link, close }: { editor: Editor; link: string | null; close: () => void }) {
  const [url, setUrl] = useState(link ?? '');
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const href = url.trim() && !/^[a-z][a-z\d+.-]*:/i.test(url.trim()) ? `https://${url.trim()}` : url.trim();
    editor.view.focus();
    const chain = editor.chain().extendMarkRange('link');
    if (!href) chain.unsetLink().run();
    else if (editor.state.selection.empty && !link) chain.insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run();
    else chain.setLink({ href }).run();
    close();
  };
  return (
    <form onSubmit={save} onKeyDown={(e) => { if (e.key === 'Escape') { close(); editor.commands.focus(); } }}>
      <input className="field" autoFocus aria-label="Link address" placeholder="Paste a link" value={url} onChange={(e) => setUrl(e.target.value)} />
      <button className="btn sm" type="submit">{url.trim() || !link ? 'Set link' : 'Remove link'}</button>
    </form>
  );
}

function PickNote({ notes, pick, close }: { notes: string[]; pick: (path: string) => void; close: () => void }) {
  const [text, setText] = useState('');
  const words = searchWords(text);
  const found = notes.filter((p) => words.every((w) => p.toLowerCase().includes(w))).slice(0, 8);
  return (
    <form className="pick-note" onSubmit={(e) => { e.preventDefault(); if (found[0]) pick(found[0]); }} onKeyDown={(e) => { if (e.key === 'Escape') close(); }}>
      <input className="field" autoFocus aria-label="Find a note to link to" placeholder="Which note?" value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn g sm" type="button" onClick={close}>Cancel</button>
      <div role="group" aria-label="Notes to link to">
        {found.map((p) => <button key={p} type="button" className="btn g sm" title={p} onClick={() => pick(p)}><FileText size={13} aria-hidden /> {noteTitle(p)}</button>)}
        {!found.length && <span className="sub">No note has that name.</span>}
      </div>
    </form>
  );
}

/** Typing / on an empty line lists the blocks; more letters narrow it down. */
function SlashMenu({ editor, keysRef, tools }: { editor: Editor; keysRef: React.RefObject<((key: string) => boolean) | null>; tools: Tool[] }) {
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
  const found = word === null || word === closed ? [] : tools.filter((b) => b.name.toLowerCase().includes(word));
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
