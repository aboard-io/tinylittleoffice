import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html, nothing } from 'lit';
import { action } from 'storybook/actions';
import { icon, iconNamed, UI } from '../../src/kit/draw/icons.ts';
import { searchIcons } from '../../src/kit/draw/icons-search.ts';
import { chooseIcon, type IconChoice } from '../../src/kit/ui/icons-picker.ts';
import type { ToDialog } from '../../src/kit/ui/dialog.ts';

/**
 * The icons: the interface's own (kit/draw/icons.ts `UI`, from Lucide), all of Lucide, which a document can use, with
 * the picker's search, and the picker itself with its emoji (kit/ui/icons-picker.ts `chooseIcon`).
 */
const meta = { title: 'Foundations/Icons' } satisfies Meta;
export default meta;

/** The icons of `UI` by key, at the size of a bar's (`icon(node)`, 20). */
export const Interface: StoryObj = {
  render: () =>
    html`<div class="sb-icons">
      ${Object.entries(UI).map(([name, node]) => html`<figure class="sb-icon">${icon(node)}<figcaption>${name}</figcaption></figure>`)}
    </div>`,
};

/** Lucide's icons under the names that a document uses. The search matches the name, tags and category, best first. */
export const Library: StoryObj<{ query: string; size: number }> = {
  args: { query: 'calendar', size: 24 },
  argTypes: { query: { control: 'text' }, size: { control: { type: 'range', min: 12, max: 48, step: 4 } } },
  render: ({ query, size }) => {
    const names = searchIcons(query, 120);
    return html`<p class="sb-caption">${names.length} icons for “${query}”</p>
      <div class="sb-icons">
        ${names.map((name) => {
          const node = iconNamed(name);
          return node ? html`<figure class="sb-icon">${icon(node, size)}<figcaption>${name}</figcaption></figure>` : nothing;
        })}
      </div>`;
  },
};

type PickerArgs = Required<Pick<IconChoice, 'emoji' | 'none'>> & { current: string; suggested: string };

/** The icon and emoji picker, open from the start and again with its button. The Actions panel shows what is picked. */
export const Picker: StoryObj<PickerArgs> = {
  args: { emoji: true, none: false, current: 'heart', suggested: 'cake, gift, party-popper' },
  argTypes: {
    emoji: { description: 'Offer the Emoji set beside the icons' },
    none: { description: 'Offer “No icon”, which picks ""' },
    current: { description: 'The icon there now, shown pressed' },
    suggested: { description: 'Icons offered first, by name, comma-separated' },
  },
  // The picker is a modal on the page's body, so it is closed when the story is.
  beforeEach: () => () => document.querySelectorAll<ToDialog>('to-dialog.to-icons').forEach((d) => d.close()),
  render: (args) => {
    const open = () =>
      void chooseIcon({
        emoji: args.emoji,
        none: args.none,
        current: args.current,
        suggested: args.suggested
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      }).then(action('picked'));
    queueMicrotask(open);
    return html`<button type="button" class="to-btn" @click=${open}>${icon(iconNamed('smile') ?? UI.plus)}<span>Choose an icon</span></button>`;
  },
};
