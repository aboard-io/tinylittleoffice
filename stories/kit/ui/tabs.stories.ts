import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { action } from 'storybook/actions';
import { html } from 'lit';
import { FileText, LayoutGrid, Table, Waypoints } from 'lucide';
import type { Tab } from '../../../src/editors.ts';
import '../../../src/kit/ui/tabs.ts';

interface TabsArgs {
  value: string;
}

/** A project's views, each with its own address. Two of them show a count. */
const VIEWS: Tab[] = [
  { value: 'overview', label: 'Overview', href: '#overview', icon: LayoutGrid },
  { value: 'graph', label: 'Graph', href: '#graph', icon: Waypoints },
  { value: 'model', label: 'Model', href: '#model', count: 12, icon: Table },
  { value: 'documents', label: 'Documents', href: '#documents', count: 3, icon: FileText },
];

/**
 * <to-tabs>: a row of a page's views (docs/library.md, The kit's small pieces), each a link, with the current one
 * marked `aria-current`. "tabpick" fires when one is chosen. A page with its own routing prevents it, as here, so
 * that the Storybook's address does not change.
 */
const meta = {
  title: 'Kit/UI/Tabs',
  component: 'to-tabs',
  args: { value: 'overview' },
  render: ({ value }) =>
    html`<to-tabs
      label="Views of this project"
      .tabs=${VIEWS}
      .value=${value}
      @tabpick=${(e: CustomEvent) => {
        e.preventDefault();
        action('tabpick')(e.detail.value);
      }}
    ></to-tabs>`,
} satisfies Meta<TabsArgs>;
export default meta;

export const Views: StoryObj<TabsArgs> = {};
/** Tabs without addresses are buttons, with `aria-current="true"` on the current one. */
export const Buttons: StoryObj<TabsArgs> = {
  args: { value: 'model' },
  render: ({ value }) => html`<to-tabs label="Views" .tabs=${VIEWS.map(({ href: _href, ...tab }) => tab)} .value=${value} @tabpick=${(e: CustomEvent) => action('tabpick')(e.detail.value)}></to-tabs>`,
};
/** At a phone's width the row scrolls sideways and does not wrap. */
export const Narrow: StoryObj<TabsArgs> = {
  render: ({ value }) => html`<div style="max-width: 18rem"><to-tabs label="Views" .tabs=${VIEWS} .value=${value} @tabpick=${(e: CustomEvent) => e.preventDefault()}></to-tabs></div>`,
};
