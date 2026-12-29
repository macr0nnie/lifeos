import { Node } from '@tiptap/core';

/** Text the editor keeps as it is, such as HTML, footnotes or maths, shown in the note's own words. */
export const PlainBlock = Node.create({
  name: 'plainBlock',
  group: 'block',
  content: 'text*',
  marks: '',
  code: true,
  defining: true,
  parseHTML: () => [{ tag: 'pre[data-plain]', preserveWhitespace: 'full' as const, priority: 100 }],
  renderHTML: () => ['pre', { 'data-plain': '' }, 0],
});
