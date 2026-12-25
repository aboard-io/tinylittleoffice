import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { action } from 'storybook/actions';
import { html } from 'lit';
import { apps, pickTemplate, type PickedTemplate } from '../../../src/editors.ts';
import '../../../src/kit/ui/template-picker.ts';
import type { ToTemplatePicker } from '../../../src/kit/ui/template-picker.ts';
import { registerBoard } from '../../../src/board.ts';

/** The apps of a host that uses only a few, the Board among them, which a page must register. */
registerBoard();
const FEW = ['write', 'deck', 'sheet', 'outline', 'board'];

interface PickerArgs {
  app: string;
}

/**
 * `pickTemplate(app?)` and <to-template-picker>: choose a template, which is returned and not opened
 * (docs/library.md, A template picker). Each has a small preview (<to-preview>), with Blank first. The result is `{
 * app, id, title, text }`, shown here and in the Actions panel ("templatepick"). Without an app, it lists each app's
 * templates under its name.
 */
const meta = {
  title: 'Kit/UI/Template picker',
  component: 'to-template-picker',
  args: { app: 'write' },
  argTypes: { app: { control: 'select', options: ['', ...apps().map((a) => a.id)], description: 'The app (`appOf(id).templates()`); none for every app' } },
  render: ({ app }) => {
    const shown = document.createElement('pre');
    shown.className = 'sb-caption';
    const pick = async () => {
      const picked: PickedTemplate | null = await pickTemplate(app || undefined);
      action('templatepick')(picked);
      shown.textContent = picked ? `${picked.app} / ${picked.id}: ${picked.title}\n\n${picked.text.slice(0, 400)}` : 'Let go';
    };
    return html`<button type="button" class="to-btn" @click=${pick}><span>Choose a template</span></button>${shown}`;
  },
} satisfies Meta<PickerArgs>;
export default meta;

export const OneApp: StoryObj<PickerArgs> = {};
export const EveryApp: StoryObj<PickerArgs> = { args: { app: '' } };
/** The element placed in the page and open from the start. */
export const Open: StoryObj<PickerArgs> = {
  args: { app: 'sheet' },
  render: ({ app }) => {
    const el = document.createElement('to-template-picker');
    el.setAttribute('app', app);
    el.addEventListener('templatepick', (e) => action('templatepick')((e as CustomEvent).detail));
    requestAnimationFrame(() => void (el as HTMLElement & { show(): Promise<unknown> }).show());
    return el;
  },
};
/**
 * For a host with a few apps (`pickTemplate(['write', 'deck', 'sheet', 'outline', 'board'])`): first a menu of the
 * apps with their icons, names and descriptions, then the chosen one's templates, with a way back.
 */
export const FewApps: StoryObj<PickerArgs> = {
  argTypes: { app: { table: { disable: true } } },
  render: () => {
    const shown = document.createElement('pre');
    shown.className = 'sb-caption';
    const pick = async () => {
      const picked = await pickTemplate(FEW);
      action('templatepick')(picked);
      shown.textContent = picked ? `${picked.app} / ${picked.id}: ${picked.title}` : 'Let go';
    };
    return html`<button type="button" class="to-btn" @click=${pick}><span>New document</span></button>${shown}`;
  },
};
/** The menu of a few apps, open from the start. */
export const FewAppsOpen: StoryObj<PickerArgs> = {
  argTypes: { app: { table: { disable: true } } },
  render: () => {
    const el = document.createElement('to-template-picker') as ToTemplatePicker;
    el.apps = FEW;
    el.addEventListener('templatepick', (e) => action('templatepick')((e as CustomEvent).detail));
    requestAnimationFrame(() => void el.show());
    return el;
  },
};
