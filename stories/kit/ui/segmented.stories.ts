import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { action } from 'storybook/actions';
import { html } from 'lit';
import { CalendarDays, Columns3, Table } from 'lucide';
import { apps, type Segment } from '../../../src/editors.ts';
import '../../../src/kit/ui/segmented.ts';

interface SegmentedArgs {
  value: string;
}

/**
 * <to-segmented>: a choice of a few options as a row of segments (docs/library.md, The kit's small pieces). It is a
 * radio group: Tab reaches the chosen segment, and the arrow keys, Home, End or a click choose another. "change" has
 * the choice (`{ value }`).
 */
const meta = {
  title: 'Kit/UI/Segmented',
  component: 'to-segmented',
  args: { value: 'mine' },
  render: ({ value }) =>
    html`<to-segmented
      label="Whose"
      .options=${[
        { value: 'mine', label: 'My' },
        { value: 'all', label: 'All' },
      ]}
      .value=${value}
      @change=${(e: CustomEvent) => action('change')(e.detail.value)}
    ></to-segmented>`,
} satisfies Meta<SegmentedArgs>;
export default meta;

export const MyAndAll: StoryObj<SegmentedArgs> = {};
/** With icons: a page's views of the same records. */
export const Views: StoryObj<SegmentedArgs> = {
  args: { value: 'table' },
  render: ({ value }) => {
    const options: Segment[] = [
      { value: 'board', label: 'Board', icon: Columns3 },
      { value: 'table', label: 'Table', icon: Table },
      { value: 'calendar', label: 'Calendar', icon: CalendarDays },
    ];
    return html`<to-segmented label="View" .options=${options} .value=${value} @change=${(e: CustomEvent) => action('change')(e.detail.value)}></to-segmented>`;
  },
};
/** A long choice, the suite's apps, at a phone's width. The segments share the row, and their words are cut short where needed. */
export const Many: StoryObj<SegmentedArgs> = {
  args: { value: 'write' },
  render: ({ value }) =>
    html`<div style="max-width: 22rem">
      <to-segmented label="App" .options=${apps()
        .slice(0, 5)
        .map((a) => ({ value: a.id, label: a.name }))} .value=${value} @change=${(e: CustomEvent) => action('change')(e.detail.value)}></to-segmented>
    </div>`,
};
