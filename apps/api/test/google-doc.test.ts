import { describe, expect, it } from 'vitest';
import { nextRequests, parseMarkdown, readUnits, toMarkdown } from '../src/projects/google-doc';
import { FakeDoc, para } from './fake-doc';

const read = (d: FakeDoc) => toMarkdown(readUnits(d.json()));
function write(d: FakeDoc, md: string) {
  for (let n = 0; n < 8; n++) {
    const requests = nextRequests(d.json(), parseMarkdown(md));
    if (!requests.length) return n;
    try { d.apply(requests); } catch (e) { throw new Error(`${(e as Error).message}\n${read(d)}\n=====>\n${md}\n${JSON.stringify(requests)}\n${JSON.stringify(d.json().body.content.map((c) => [c.startIndex, c.endIndex, c.table ? 'table' : 'p']))}`); }
  }
  throw new Error(`Did not settle:\n${md}\n---\n${read(d)}`);
}
const canonical = (md: string) => { const d = new FakeDoc([]); write(d, md); return read(d); };

const NOTE = `# Résumé

Built **fast** things, *often* with [Acme](https://acme.com/a?b=1&c=2) and \`code\`.

## Work

- Led a team
    - of four
- [x] Sent
- [ ] Reply

1. One
2. Two

> Quoted

---

| Company | Role |
| --- | --- |
| Acme | **Lead** |
| Birch |  |

\`\`\`
let a = 1;

let b = 2;
\`\`\`

Last 5 \\* 3 = 15 and snake\\_case
`;

describe('Google Docs as notes', () => {
  it('writes a note into an empty Doc and reads the same note back', () => {
    const d = new FakeDoc([]);
    write(d, NOTE);
    expect(read(d)).toBe(NOTE);
    expect(nextRequests(d.json(), parseMarkdown(read(d)))).toEqual([]);
    expect(Object.keys(d.lists)).toHaveLength(2); // one list each, so numbers count up
  });

  it('changes only the words that changed, and keeps the look of the Doc', () => {
    const fancy = { weightedFontFamily: { fontFamily: 'Garamond' }, fontSize: 11, underline: true };
    const d = new FakeDoc([para('Ronnie Example', { namedStyleType: 'TITLE', alignment: 'CENTER' }, { fontSize: 30 }), para(''), para('Engineer at Acme\t2024', { alignment: 'END' }, fancy), para('Other', {}, fancy)]);
    expect(read(d)).toBe('# Ronnie Example\n\nEngineer at Acme\t2024\n\nOther\n');
    write(d, read(d).replace('Engineer', 'Senior engineer').replace('Acme', '**Birch**'));
    const [title, gap, job, other] = d.els as ReturnType<typeof para>[];
    expect([title!.style, gap!.chars.length, job!.style.alignment, other]).toEqual([{ namedStyleType: 'TITLE', alignment: 'CENTER' }, 0, 'END', para('Other', {}, fancy)]);
    expect(job!.chars.map((c) => c.ch).join('')).toBe('Senior engineer at Birch\t2024');
    expect(job!.chars.every((c) => c.style.fontSize === 11 && c.style.underline)).toBe(true);
    expect(job!.chars.filter((c) => c.style.bold).map((c) => c.ch).join('')).toBe('Birch');
  });

  it('keeps pictures and chips, and refuses to change what it can’t rebuild', () => {
    const p = para('Me: x, hi');
    p.chars[4] = { ch: '', style: {}, thing: 'inlineObjectElement' };
    const joined = { rows: [[[para('a'), para('b')], [para('c')]]] };
    const d = new FakeDoc([p, joined, para('end')]);
    expect(read(d)).toBe('Me: ⟦picture⟧, hi\n\n| a b | c |\n| --- | --- |\n\nend\n');
    write(d, read(d).replace('hi', 'hello').replace('Me', 'You').replace('end', 'The end'));
    expect(p.chars.filter((c) => c.thing)).toHaveLength(1);
    expect(read(d)).toContain('You: ⟦picture⟧, hello');
    expect(() => write(d, read(d).replace('| c |', '| d |'))).toThrow();
    write(d, 'You: ⟦picture⟧, hello\n\nThe end\n');
    expect(d.els).not.toContain(joined);
  });

  it('words that look like Markdown stay words, and odd formatting is left alone', () => {
    const odd = para('a"b"c');
    odd.chars.slice(1, 4).forEach((c) => { c.style = { bold: true }; });
    const lines = ['# not a heading', '- no list', '1. nor this', '* star *', '`tick', '[x](y)', '<b>', 'a | b', '===', 'x &amp; y', '> quote', '~~no~~', 'C:\\dir', 'https://a.com/x_y_z', '+ plus', '[ ] box', '⟦odd'];
    const d = new FakeDoc([...lines.map((l) => para(l)), odd]);
    expect(nextRequests(d.json(), parseMarkdown(read(d)))).toEqual([]);
    write(d, read(d).replace('a"b"c', 'a"b"cd'));
    expect(odd.chars.map((c) => [c.ch, !!c.style.bold])).toEqual([['a', false], ['"', true], ['b', true], ['"', true], ['c', false], ['d', false]]);
  });

  it('settles on any edit, from any Doc', () => {
    let seed = 7;
    const rnd = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    const parts = ['plain words', 'some **bold** text', '*it* and `co`', '# Title', '## Part *two*', '- a\n- b\n    - c\n- d', '1. x\n2. y', '- [ ] do\n- [x] did', '| a | b |\n| --- | --- |\n| c | **d** |', '| a |\n| --- |\n| q |\n| r |', '```\ncode\n\nmore\n```', '> said', '---', '[li](https://x.io) end', 'emoji 😀 here', 'emoji 😁 here', 'one  \ntwo'];
    const note = () => Array.from({ length: rnd(7) }, () => parts[rnd(parts.length)]!).join('\n\n');
    for (let n = 0; n < 300; n++) {
      const [from, to] = [note(), note()];
      const d = new FakeDoc([]);
      write(d, from);
      const kept = read(d);
      expect(canonical(kept)).toBe(kept);
      write(d, to);
      expect(read(d), `${from}\n=====>\n${to}`).toBe(canonical(to));
    }
  });
});
