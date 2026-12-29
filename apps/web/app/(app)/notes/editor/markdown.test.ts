import { Node, type Node as DocNode } from '@tiptap/pm/model';
import { getSchema } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { blockToMarkdown, extensions, openNote } from './markdown';
import { hasClash, mergeNotes, settle } from './merge';

const schema = getSchema(extensions);
const doc = (json: object): DocNode => Node.fromJSON(schema, json);
const types = (md: string) => openNote(md).content.content!.map((n) => n.type);
const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

const NOTE = `---
tags: [jobs, 2027]
---

# Acme *interview*
Straight after the heading, with [[People/Sam|Sam]] and #tag and snake_case_name.


* star bullet
* another
    * deep

- [ ] ask about pay
- [x] send CV

| Round | When |
|---|--:|
| 1 | **Mon** |

> [!note] Callout
> Keep me

<details>raw html</details>

$$
x_1 < y
$$

![[photo.png]] and ![alt](a.png)

Footnote[^1].

[^1]: Here.

\`\`\`js
const a = 1 < 2 && b;
\`\`\`
***
End, no newline`;

describe('notes in the editor', () => {
  it('gives an untouched note back exactly, whatever is in it', () => {
    for (const md of [NOTE, NOTE.replace(/\n/g, '\r\n'), `${NOTE}\n`, '', '\n\n', 'a\n\n\n\nb\n\n', '- a\n\t- tab\n\ttext', '1) one\n2) two', 'a  \nb', '# \n\ntext', '\tcode', '- [ ] \n', '| a |\n|---|\n| x \\| y |', '[x]: http://a.b\n\n[x]']) {
      const note = openNote(md);
      expect(note.toMarkdown(doc(note.content))).toBe(md);
    }
  });

  it('shows ordinary blocks as rich text and keeps the rest as its own text', () => {
    expect(types('# A\n\ntext\n\n- a\n\nmore\n\n- [ ] b\n\n> q\n\n---\n\n| a |\n|---|\n| b |')).toEqual(['heading', 'paragraph', 'bulletList', 'paragraph', 'taskList', 'blockquote', 'horizontalRule', 'table']);
    expect(types('<div>x</div>\n\n$$\nx_1 *a* \\frac\n$$')[0]).toBe('plainBlock');
    expect(types('see ![alt](a.png)\n\n[![badge](b.svg)](https://a.b)')).toEqual(['paragraph', 'plainBlock']);
  });

  it('changes only the block that was edited', () => {
    const note = openNote(NOTE);
    const content = [...note.content.content!];
    const i = content.findIndex((n) => n.type === 'paragraph');
    content[i] = paragraph('Changed to [[Other]] at 5 < 6 & snake_case.');
    const out = note.toMarkdown(doc({ type: 'doc', content }));
    expect(out).toBe(NOTE.replace(/Straight after.*\n/, 'Changed to [[Other]] at 5 < 6 & snake_case.\n').replace(/snake_case\.\n\n\n/, 'snake_case.\n\n'));
    content.splice(i, 0, paragraph('New one'));
    expect(note.toMarkdown(doc({ type: 'doc', content }))).toContain('# Acme *interview*\nNew one\n\nChanged to');
    content.splice(0, content.length, { type: 'paragraph' });
    expect(note.toMarkdown(doc({ type: 'doc', content }))).toBe('---\ntags: [jobs, 2027]\n---\n\n');
  });

  it('shows links to notes and pictures without their brackets, and writes them back as they were', () => {
    const links = (md: string) => JSON.stringify(openNote(md).content).match(/"label":"[^"]*","picture":(true|false)/g)?.map((m) => m.replace(/"label":"|","picture":/g, ' ').trim());
    expect(links('[[People/Sam]] [[People/Sam|him]] [[Sam#Work]] ![[map.png|300]] ![a map](Files/map%20b.png) ![[Sam]]')).toEqual(['Sam false', 'him false', 'Sam Work false', 'map.png true', 'a map true', 'Sam false']);
    expect(links('`[[code]]`\n\n```\n[[code]]\n```')).toBeUndefined();
    for (const md of ['**see [[A_b|B]] now** and ![x y](a_b.png "t")', '- [ ] ask [[Sam]]\n- [ ] ![[map.png]]', '# [[Sam]]', '> [!tip] Look at [[Sam]]', '| [[A\\|b]] | c |\n| --- | --- |\n| ![[map.png\\|30]] | d |']) {
      const block = openNote(md).content.content![0]!;
      expect(block.type, md).not.toBe('plainBlock');
      expect(blockToMarkdown(block).replace(/ +/g, ' ').replace(/-{3,}/g, '---')).toBe(md);
    }
  });

  it('writes what you type so it reads back the same', () => {
    for (const text of ['1. not a list', '# not a heading', '- dash', '*stars* and _lines_', '<b>typed</b>', 'a | b', '> quote', '`tick`', '[x] [^1]', '---', '1) no', '#tag', '&amp; &lt;b']) {
      const md = openNote('').toMarkdown(doc({ type: 'doc', content: [paragraph(text)] }));
      expect(openNote(md).content.content).toEqual([paragraph(text)]);
    }
  });
});

describe('two edits of one note', () => {
  const base = 'one\n\ntwo\n\nthree\n';
  it('joins edits in different places', () => {
    const merged = mergeNotes(base, 'ONE\n\ntwo\n\nthree\n', 'one\n\ntwo\n\nTHREE\n\nfour\n');
    expect(hasClash(merged)).toBe(false);
    expect(settle(merged)).toBe('ONE\n\ntwo\n\nTHREE\n\nfour\n');
  });
  it('keeps both versions when the same lines changed', () => {
    const merged = mergeNotes(base, 'one\n\nmine\n\nthree\n', 'one\n\ntheirs\n\nthree\n');
    expect(hasClash(merged)).toBe(true);
    expect(settle(merged, 'mine')).toBe('one\n\nmine\n\nthree\n');
    expect(settle(merged, 'theirs')).toBe('one\n\ntheirs\n\nthree\n');
    expect(settle(merged)).toBe('one\n\nmine\n\ntheirs\n\nthree\n');
  });
});
