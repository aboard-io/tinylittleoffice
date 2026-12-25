import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { Template } from '../../../src/editors.ts';
import '../../../src/kit/ui/find.ts';
import type { ToFind } from '../../../src/kit/ui/find.ts';
import { editorBox, templatesOf } from '../../support.ts';

type Loaded = { loaded: { templates: Template[] } };
interface FindArgs {
  query: string;
}

/**
 * <to-find>: Find in this document (Mod+F on the site). A small bar with the words to find, the number of matches and
 * the current one, previous, next and Close. Its `target` is the element it searches, here the Word Processor's box
 * over the meeting notes template. The matches are marked with CSS highlights, so the page is not changed. An editor
 * whose text is not in the page does its own search (`find`).
 */
const meta = {
  title: 'Kit/UI/Find',
  component: 'to-find',
  args: { query: 'what' },
  loaders: [async () => ({ templates: await templatesOf('write') })],
  render: ({ query }, ctx) => {
    const tpl = (ctx as unknown as Loaded).loaded.templates.find((t) => t.id === 'meeting')!;
    const find = document.createElement('to-find') as ToFind;
    const ed = editorBox('write', tpl.doc, {
      ready: async () => {
        find.target = ed;
        await find.show();
        const input = find.input!;
        input.value = query;
        input.dispatchEvent(new Event('input'));
      },
    });
    return html`${ed}${find}`;
  },
} satisfies Meta<FindArgs>;
export default meta;

export const Find: StoryObj<FindArgs> = {};
