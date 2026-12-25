import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { apps, appOf } from '../../../src/editors.ts';
import { editorBox } from '../../support.ts';

/**
 * `mount(app, text, into, onChange, own)` (kit/core/mount.ts): puts an app's editor in a page. Undo and redo work
 * inside it, and the Actions panel shows its "docchange", "docops" and "docpick". Choose any app of the suite, blank
 * or with its first template.
 */
type MountArgs = { app: string; start: 'template' | 'blank'; readOnly: boolean };

const meta = {
  title: 'Kit/Core/Mount',
  args: { app: 'write', start: 'template', readOnly: false },
  argTypes: {
    app: { control: 'select', options: apps().map((a) => a.id), description: 'The app’s id (`apps()`, the suite’s, in order)' },
    start: { control: 'inline-radio', options: ['template', 'blank'], description: 'Its first template, or `blank()`' },
    readOnly: { description: '`own.readOnly`: shown, not edited' },
  },
  loaders: [async ({ args }) => ({ first: (await appOf(args.app as string)!.templates())[0]?.doc })],
  render: (args, { loaded }) => {
    const def = appOf(args.app)!;
    return editorBox(args.app, args.start === 'blank' ? def.blank() : ((loaded.first as string | undefined) ?? def.blank()), { readOnly: args.readOnly });
  },
} satisfies Meta<MountArgs>;
export default meta;

export const Mount: StoryObj<MountArgs> = {};
/** Read-only. The Calendar keeps back, forward and Today, and the other apps have no bar. */
export const ReadOnly: StoryObj<MountArgs> = { args: { app: 'cal', readOnly: true } };
