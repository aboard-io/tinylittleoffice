import type { Meta } from '@storybook/web-components-vite';
import { templates as list } from '../../src/apps/solid/templates.ts';
import { appMeta, blank, editable, readOnly, shared, templates, type AppArgs } from './app.ts';

/** The 3D Builder: a model built of solids, placed, sized, turned and coloured, seen from a camera that turns round it; drawn without a GPU. */
const meta = {
  title: 'Apps/3D Builder',
  component: 'to-solid-editor',
  ...appMeta(
    'solid',
    list().map((t) => t.id),
  ),
} satisfies Meta<AppArgs>;
export default meta;

export const Editable = editable();
export const ReadOnly = readOnly();
export const Blank = blank('solid');
export const Shared = shared('solid');
export const Templates = templates('solid');
