import { describe, expect, it } from 'vitest';
import { noteTitle, obsidianNote, obsidianUrl, splitWikilinks, withoutFrontmatter } from './vault';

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
});
