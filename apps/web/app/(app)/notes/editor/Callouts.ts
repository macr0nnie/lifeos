import { Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

/** Obsidian's coloured boxes are quotes that start with [!note]. They show as a box with that name, without the brackets. */
export const Callouts = Extension.create({
  name: 'callouts',
  addProseMirrorPlugins: () => [new Plugin({
    props: {
      decorations({ doc }) {
        const found: Decoration[] = [];
        doc.descendants((node, pos) => {
          const mark = node.type.name === 'blockquote' && /^\[!([\w-]+)\][+-]? ?/.exec(node.firstChild?.textContent ?? '');
          if (mark) found.push(Decoration.node(pos, pos + node.nodeSize, { 'data-callout': mark[1]!.toLowerCase() }), Decoration.inline(pos + 2, pos + 2 + mark[0].length, { class: 'callout-mark' }));
        });
        return DecorationSet.create(doc, found);
      },
    },
  })],
});
