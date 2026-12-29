import { describe, expect, it } from 'vitest';
import { linkFinder, linksIn, noteTitle, obsidianNote, plainWords, obsidianUrl, splitWikilinks, withoutFrontmatter } from './vault';

describe('vault notes', () => {
  it('splits wikilinks out of text', () => {
    expect(splitWikilinks('See [[Games/GDD#Goals|the plan]] and ![[map.png]].')).toEqual([
      'See ', { file: 'Games/GDD#Goals', label: 'the plan' }, ' and ', { file: 'map.png', label: 'map.png' }, '.',
    ]);
    expect(splitWikilinks('a [[broken] link')).toEqual(['a [[broken] link']);
  });

  it('drops frontmatter only at the top', () => {
    expect(withoutFrontmatter('---\r\ntags: x\r\n---\r\n# Hi')).toBe('# Hi');
    expect(withoutFrontmatter('---\n---\nHi')).toBe('Hi');
    expect(withoutFrontmatter('Hi\n\n---\n\nthere\n\n---\n')).toBe('Hi\n\n---\n\nthere\n\n---\n');
  });

  it('reads and writes Obsidian links', () => {
    expect(obsidianNote(obsidianUrl('My Games', 'Moss & Hollow/GDD'))).toEqual({ vault: 'My Games', path: 'Moss & Hollow/GDD' });
    expect(obsidianNote('obsidian://advanced-uri?vault=G&file=GDD')).toBeNull();
    expect(noteTitle('Games/GDD.md')).toBe('GDD');
  });

  it('finds what a link points at: beside the note, from the top, or by name', () => {
    const find = linkFinder(['Games/Ideas.md', 'Ideas.md', 'Games/Art/Map.md', 'Files/map.png', 'v1.2 plan.md']);
    expect(find('Games/GDD.md', 'Ideas')).toBe('Games/Ideas.md');
    expect(find('GDD.md', 'ideas#Part')).toBe('Ideas.md');
    expect(find('GDD.md', 'Games/Ideas')).toBe('Games/Ideas.md');
    expect(find('Games/Art/Map.md', '../Ideas.md')).toBe('Games/Ideas.md');
    expect(find('GDD.md', 'Art/Map')).toBe('Games/Art/Map.md');
    expect(find('GDD.md', 'map.png')).toBe('Files/map.png');
    expect(find('GDD.md', 'v1.2 plan')).toBe('v1.2 plan.md');
    expect(find('GDD.md', '#Part')).toBe('GDD.md');
    expect(find('GDD.md', 'Nope')).toBeNull();
  });

  it('lists the links in a note, leaving out code and the web', () => {
    expect(linksIn('[[A|b]] ![[p.png]] [c](My%20note.md) [d](<e f.md>) [w](https://x.y) `[[code]]`\n```\n[[block]]\n```')).toEqual(['A', 'p.png', 'My note.md', 'e f.md']);
  });

  it('shows a note as plain words', () => {
    expect(plainWords('---\ntags: x\n---\n# Hi\n\n- [ ] **Call** [[People/Sam|Sam]]\n> [!note] Ask\n[site](https://x.y)')).toBe('Hi Call Sam Ask site');
  });
});
