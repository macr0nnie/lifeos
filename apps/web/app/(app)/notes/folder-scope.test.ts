import { describe, expect, it } from 'vitest';
import { withinFolder } from './folder-scope';

describe('notes folder view', () => {
  it('keeps nested paths but not similarly named folders', () => {
    expect(withinFolder('Everyday/Today.md','Everyday')).toBe(true);
    expect(withinFolder('Everyday/Nested/Today.md','Everyday')).toBe(true);
    expect(withinFolder('Everyday-old/Today.md','Everyday')).toBe(false);
    expect(withinFolder('Second Brain/Today.md','')).toBe(true);
  });
});
