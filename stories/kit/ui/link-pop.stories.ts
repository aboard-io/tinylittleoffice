import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { action } from 'storybook/actions';
import { html } from 'lit';
import '../../../src/kit/ui/link-pop.ts';
import type { ToLinkPop } from '../../../src/kit/ui/link-pop.ts';

interface LinkArgs {
  href: string;
}

/**
 * <to-link-pop>: the popover under a link that the caret is in, with the address, Open, Edit and Remove. `ask()`
 * opens it with a field for the address. Its events are "link-set" (the address, '' to remove), "link-remove" and
 * "link-cancel". The editor places it (`show(rect, href)`) and hides it. The link below takes the place of one in the
 * text.
 */
const meta = {
  title: 'Kit/UI/Link pop',
  component: 'to-link-pop',
  args: { href: 'https://tinylittleoffice.com/' },
  render: ({ href }) =>
    html`<p class="sb-link-words">
      Words with <a class="sb-link" href=${href}>a link</a> in them.
      <to-link-pop @link-set=${(e: CustomEvent) => action('link-set')(e.detail)} @link-remove=${action('link-remove')} @link-cancel=${action('link-cancel')}></to-link-pop>
    </p>`,
} satisfies Meta<LinkArgs>;
export default meta;
type Story = StoryObj<LinkArgs>;

const at = (root: HTMLElement) => ({ pop: root.querySelector<ToLinkPop>('to-link-pop')!, rect: root.querySelector('.sb-link')!.getBoundingClientRect() });

/** The popover for a link that the caret is in. */
export const Shown: Story = {
  play: ({ canvasElement, args }) => {
    const { pop, rect } = at(canvasElement);
    pop.show(rect, args.href);
  },
};
/** The popover asking for an address, as for Mod+K. */
export const Ask: Story = {
  play: ({ canvasElement, args }) => {
    const { pop, rect } = at(canvasElement);
    pop.ask(rect, args.href);
  },
};
