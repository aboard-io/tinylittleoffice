import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { action } from 'storybook/actions';
import { html } from 'lit';
import { UI, type MenuItem } from '../../../src/editors.ts';

interface MenuArgs {
  label: string;
  caret: boolean;
  iconOnly: boolean;
  filter: boolean;
  keep: boolean;
}

const align: MenuItem[] = [
  { label: 'Left', icon: UI.alignLeft, keys: 'Mod+Shift+L', checked: true, does: action('left') },
  { label: 'Center', icon: UI.alignCenter, keys: 'Mod+Shift+E', checked: false, does: action('center') },
  { label: 'Right', icon: UI.alignRight, keys: 'Mod+Shift+R', checked: false, does: action('right') },
  { label: 'Justify', icon: UI.alignJustify, disabled: true, does: action('justify') },
];

/**
 * <to-menu>: a button that opens a menu, on the Popover API. A click outside or Escape closes it, and the focus
 * returns to the button. The arrow keys move through the items and letters jump to one, or with `filter` narrow the
 * list. An item can be a checkbox (`checked`), be under a `group`, have a `hint`, its `keys` or a `swatch`, or be a
 * row of `actions`.
 */
const meta = {
  title: 'Kit/UI/Menu',
  component: 'to-menu',
  args: { label: 'Align', caret: true, iconOnly: false, filter: false, keep: false },
  argTypes: {
    iconOnly: { description: 'The icon alone; the label is the button’s name' },
    filter: { description: 'Letters typed narrow the items' },
    keep: { description: 'Never takes the focus by a pointer (it acts on an editor’s selection)' },
  },
  // Opens the menu with a click on its button.
  play: ({ canvasElement }) => canvasElement.querySelector<HTMLElement>('to-menu > button')!.click(),
  render: (a) => html`<to-menu .label=${a.label} .icon=${UI.alignLeft} ?caret=${a.caret} ?icon-only=${a.iconOnly} ?filter=${a.filter} ?keep=${a.keep} .items=${align}></to-menu>`,
} satisfies Meta<MenuArgs>;
export default meta;
type Story = StoryObj<MenuArgs>;

/** Checkbox items with their keys, one of them disabled. */
export const Checked: Story = {};

/** Items under headings, each with a second line. */
export const Groups: Story = {
  args: { label: 'Open', filter: true },
  render: (a) =>
    html`<to-menu
      .label=${a.label}
      .icon=${UI.folder}
      ?caret=${a.caret}
      ?icon-only=${a.iconOnly}
      ?filter=${a.filter}
      .items=${[
        { label: 'Word Processor', icon: UI.text, hint: 'Words on a page', group: 'Words', does: action('write') },
        { label: 'Outliner', icon: UI.list, hint: 'Ideas under ideas', group: 'Words', does: action('outline') },
        { label: 'Spreadsheet', icon: UI.table, hint: 'Formulas and charts', group: 'Numbers', does: action('sheet') },
        { label: 'Calendar', icon: UI.calendar, hint: 'What happens when', group: 'Time', does: action('cal') },
      ]}
    ></to-menu>`,
};

/** A menu of colors. The button shows the chosen one as a dot. */
export const Swatches: Story = {
  args: { label: 'Color', iconOnly: true },
  render: (a) =>
    html`<to-menu
      .label=${a.label}
      swatch="#4f46e5"
      ?caret=${a.caret}
      ?icon-only=${a.iconOnly}
      .items=${[
        { label: 'Ink', swatch: '#18181b', does: action('ink') },
        { label: 'Indigo', swatch: '#4f46e5', checked: true, does: action('indigo') },
        { label: 'Red', swatch: '#dc2626', does: action('red') },
        { label: 'Green', swatch: '#16a34a', does: action('green') },
      ]}
    ></to-menu>`,
};

/** Rows with actions, as in the Download menu. Left and Right move between a row's buttons. */
export const Rows: Story = {
  args: { label: 'Download' },
  render: (a) =>
    html`<to-menu
      .label=${a.label}
      .icon=${UI.download}
      ?caret=${a.caret}
      ?icon-only=${a.iconOnly}
      .items=${['PDF', 'Word (.docx)', 'Markdown'].map((f) => ({
        label: f,
        does: () => {},
        actions: [
          { icon: UI.view, label: `View ${f}`, does: action(`view ${f}`) },
          { icon: UI.download, label: `Download ${f}`, does: action(`download ${f}`) },
          { icon: UI.copy, label: `Copy ${f}`, does: action(`copy ${f}`) },
        ],
      }))}
    ></to-menu>`,
};
